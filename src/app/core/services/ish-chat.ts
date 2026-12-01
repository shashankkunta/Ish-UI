import { environment } from '../../../environments/environment';

import {
  Injectable,
  DestroyRef,
  computed,
  inject,
  signal
} from '@angular/core';
import {
  IshPageContextService
} from './ish-page-context';
import {
  firstValueFrom,
  Subject,
  takeUntil
} from 'rxjs';

import {
  HttpClient,
  HttpErrorResponse
} from '@angular/common/http';

import { Auth } from './auth';

import {
  IshAction,
  IshActionTarget,
  isIshActionTarget,
  IshMessage,
  IshResponse
} from '../models/ish-chat.model';

import {
  IshLearningPlanHandoffService,
  IshLearningPlanIntent
} from './ish-learning-plan-handoff';

@Injectable()
export class IshChatService {

  private readonly storageKey =
    'tutor-ai-ish-chat-v1';

  private readonly http = inject(HttpClient);

  private readonly auth = inject(Auth);
  private readonly pageContextService =
    inject(IshPageContextService);

  private readonly destroyRef = inject(DestroyRef);

  private readonly handoff =
    inject(IshLearningPlanHandoffService);

  private readonly cancelRequests$ =
    new Subject<void>();

  private readonly apiUrl =
    `${environment.apiUrl}/ish/chat`;

  private readonly conversationUrl =
    `${environment.apiUrl}/ish/conversation`;

  private readonly planUrl =
    `${environment.apiUrl}/ish/plan`;

  private destroyed = false;

  private requestGeneration = 0;

  private nextMessageId = 2;


  // ==========================================
  // AUTHENTICATION AVAILABILITY
  // ==========================================

  readonly available = computed(() =>
    !this.destroyed &&
    this.auth.isLoggedIn() &&
    this.auth.currentUser() !== null &&
    !this.auth.isLoggingOut() &&
    !this.auth.isLoggingIn()
  );


  // ==========================================
  // CONVERSATION STATE
  // ==========================================

  private readonly welcomeMessage: IshMessage = {

    id: 1,

    role: 'assistant',

    text:
      "Hi! I'm Ish, your personal AI teacher. " +
      "I can help you create learning paths, " +
      "find courses, and continue learning. " +
      "What would you like to learn today?"

  };

  readonly messages = signal<IshMessage[]>([
    { ...this.welcomeMessage }
  ]);

  readonly responding = signal(false);

  readonly clearing = signal(false);

  readonly preparingPlan = signal(false);

  readonly clearError = signal<string | null>(null);

  readonly planError = signal<string | null>(null);

  readonly busy = computed(() =>

    this.responding() ||
    this.clearing() ||
    this.preparingPlan()

  );

  readonly messageCount = computed(() =>
    this.messages().length
  );


  // ==========================================
  // COMPONENT LIFECYCLE
  // ==========================================

  constructor() {

    try {

      localStorage.removeItem(this.storageKey);

    } catch {
      // Storage may be unavailable.
    }

    this.destroyRef.onDestroy(() => {

      this.destroyed = true;

      this.requestGeneration++;

      this.cancelRequests$.next();
      this.cancelRequests$.complete();

      this.responding.set(false);

      this.clearing.set(false);

      this.preparingPlan.set(false);

      this.clearError.set(null);

      this.planError.set(null);

      this.messages.set([]);

      this.handoff.clear();

    });

  }


  // ==========================================
  // SEND MESSAGE
  // ==========================================

  async sendMessage(text: string): Promise<void> {

    const question = text.trim();

    if (
      !question ||
      question.length > 4000 ||
      this.busy() ||
      this.clearError() !== null ||
      !this.available() ||
      this.destroyed
    ) {
      return;
    }

    const studentId =
      this.auth.currentUser()?.id;

    const sessionGeneration =
      this.auth.getSessionGeneration();

    const requestGeneration =
      ++this.requestGeneration;

    const isCurrentRequest = (): boolean =>

      !this.destroyed &&
      this.available() &&
      this.requestGeneration === requestGeneration &&
      this.auth.isCurrentSession(sessionGeneration) &&
      this.auth.currentUser()?.id === studentId;

    this.responding.set(true);

    this.planError.set(null);

    try {

      this.addMessage({

        id: this.nextMessageId++,

        role: 'user',

        text: question

      });

      const pageContext =
        this.pageContextService.getCurrentContext();

      const requestBody = {
        message: question,
        ...(pageContext !== null ? { pageContext } : {})
      };

      const response = await firstValueFrom(

        this.http.post<unknown>(
          this.apiUrl,
          requestBody
        ).pipe(
          takeUntil(this.cancelRequests$)
        )

      );

      if (!isCurrentRequest()) {
        return;
      }

      const validatedResponse =
        this.validateChatResponse(response);

      this.addMessage({

        id: this.nextMessageId++,

        role: 'assistant',

        text: validatedResponse.text,

        actions: validatedResponse.actions

      });

    } catch (error: unknown) {

      if (!isCurrentRequest()) {
        return;
      }

      this.addMessage({

        id: this.nextMessageId++,

        role: 'assistant',

        text: this.resolveChatError(error)

      });

    } finally {

      if (
        !this.destroyed &&
        this.requestGeneration === requestGeneration
      ) {

        this.responding.set(false);

      }

    }

  }


  // ==========================================
  // VALIDATE BACKEND CHAT RESPONSE
  // ==========================================

  private validateChatResponse(
    response: unknown
  ): IshResponse {

    if (!response || typeof response !== 'object' ||
        Array.isArray(response)) {
      throw new Error('Invalid Ish response');
    }

    const payload = response as Record<string, unknown>;
    const text = payload['text'];

    if (typeof text !== 'string' || !text.trim()) {
      throw new Error('Invalid Ish response text');
    }

    return {
      text: text.trim(),
      actions: this.validateActions(payload['actions'])
    };

  }

  private validateActions(value: unknown): IshAction[] {

    if (!Array.isArray(value)) {
      return [];
    }

    const actions: IshAction[] = [];
    const seen = new Set<IshActionTarget>();

    for (const item of value) {

      if (actions.length >= 3) {
        break;
      }

      if (!item || typeof item !== 'object' ||
          Array.isArray(item)) {
        continue;
      }

      const action = item as Record<string, unknown>;
      const target = action['target'];
      const label = action['label'];

      if (!isIshActionTarget(target) ||
          typeof label !== 'string' ||
          !label.trim() || label.length > 150 ||
          seen.has(target)) {
        continue;
      }

      seen.add(target);
      actions.push({ target, label: label.trim() });

    }

    return actions;

  }


  // ==========================================
  // CLEAR CONVERSATION
  // ==========================================

  async clearConversation(): Promise<boolean> {

    if (
      !this.available() ||
      this.destroyed ||
      this.clearing()
    ) {
      return false;
    }

    const studentId =
      this.auth.currentUser()?.id;

    const sessionGeneration =
      this.auth.getSessionGeneration();

    const requestGeneration =
      ++this.requestGeneration;

    const isCurrentRequest = (): boolean =>

      !this.destroyed &&
      this.available() &&
      this.requestGeneration === requestGeneration &&
      this.auth.isCurrentSession(sessionGeneration) &&
      this.auth.currentUser()?.id === studentId;

    this.clearing.set(true);

    this.clearError.set(null);

    this.planError.set(null);

    // Cancel pending chat and learning-plan requests.

    this.cancelRequests$.next();

    this.responding.set(false);

    this.preparingPlan.set(false);

    this.handoff.clear();

    try {

      await firstValueFrom(

        this.http.delete<void>(
          this.conversationUrl
        ).pipe(
          takeUntil(this.cancelRequests$)
        )

      );

      if (!isCurrentRequest()) {
        return false;
      }

      this.nextMessageId = 2;

      this.messages.set([
        { ...this.welcomeMessage }
      ]);

      this.handoff.clear();

      return true;

    } catch (error: unknown) {

      if (!isCurrentRequest()) {
        return false;
      }

      this.clearError.set(
        this.resolveClearError(error)
      );

      return false;

    } finally {

      if (
        !this.destroyed &&
        this.requestGeneration === requestGeneration
      ) {

        this.clearing.set(false);

      }

    }

  }


  // ==========================================
  // PREPARE BACKEND LEARNING PLAN
  // ==========================================

  async prepareLearningPath(): Promise<boolean> {

    if (
      !this.available() ||
      this.destroyed ||
      this.busy() ||
      this.clearError() !== null
    ) {
      return false;
    }

    const studentId =
      this.auth.currentUser()?.id;

    const sessionGeneration =
      this.auth.getSessionGeneration();

    const requestGeneration =
      ++this.requestGeneration;

    const isCurrentRequest = (): boolean =>

      !this.destroyed &&
      this.available() &&
      this.requestGeneration === requestGeneration &&
      this.auth.isCurrentSession(sessionGeneration) &&
      this.auth.currentUser()?.id === studentId;

    this.preparingPlan.set(true);

    this.planError.set(null);

    this.handoff.clear();

    try {

      const response = await firstValueFrom(

        this.http.get<unknown>(
          this.planUrl
        ).pipe(
          takeUntil(this.cancelRequests$)
        )

      );

      if (!isCurrentRequest()) {
        return false;
      }

      const plan =
        this.validateLearningPlan(response);

      this.handoff.setPlan(plan);

      return true;

    } catch (error: unknown) {

      if (!isCurrentRequest()) {
        return false;
      }

      // No existing plan.
      // Allow manual course creation.

      if (
        error instanceof HttpErrorResponse &&
        error.status === 404
      ) {

        this.handoff.clear();

        return true;

      }

      this.handoff.clear();

      this.planError.set(
        this.resolvePlanError(error)
      );

      return false;

    } finally {

      if (
        !this.destroyed &&
        this.requestGeneration === requestGeneration
      ) {

        this.preparingPlan.set(false);

      }

    }

  }


  // ==========================================
  // VALIDATE BACKEND LEARNING PLAN
  // ==========================================

  private validateLearningPlan(
    response: unknown
  ): IshLearningPlanIntent {

    if (
      !response ||
      typeof response !== 'object' ||
      Array.isArray(response)
    ) {

      throw new Error('Invalid learning plan');

    }

    const plan =
      response as Record<string, unknown>;

    const goal = this.readString(plan['goal']);

    const topic = this.readString(plan['topic']);

    if (!goal) {

      throw new Error('Learning goal is required');

    }

    const rawLevel = plan['level'];

    let level: IshLearningPlanIntent['level'] =
      null;

    if (
      rawLevel === 'beginner' ||
      rawLevel === 'intermediate' ||
      rawLevel === 'advanced'
    ) {

      level = rawLevel;

    } else if (
      rawLevel !== null &&
      rawLevel !== undefined
    ) {

      throw new Error('Invalid learning level');

    }

    const durationWeeks = this.readNumber(
      plan['durationWeeks'],
      1,
      52,
      true
    );

    const hoursPerDay = this.readNumber(
      plan['hoursPerDay'],
      0.5,
      12
    );

    return {

      goal,

      topic: topic ?? '',

      level,

      durationWeeks,

      hoursPerDay,

      learningObjective:
        this.readString(
          plan['learningObjective']
        ),

      existingKnowledge:
        this.readStringList(
          plan['existingKnowledge']
        ),

      preferredTopics:
        this.readStringList(
          plan['preferredTopics']
        ),

      excludedTopics:
        this.readStringList(
          plan['excludedTopics']
        ),

      preferences:
        this.readPreferences(
          plan['preferences']
        ),

      careerGoal:
        this.readString(
          plan['careerGoal']
        ),

      frontend:
        this.readStringList(
          plan['frontend']
        ),

      backend:
        this.readStringList(
          plan['backend']
        ),

      databases:
        this.readStringList(
          plan['databases']
        ),

      existingSkills:
        this.readStringList(
          plan['existingSkills']
        )

    };

  }


  // ==========================================
  // VALIDATION HELPERS
  // ==========================================

  private readString(
    value: unknown
  ): string | null {

    if (
      value === null ||
      value === undefined
    ) {
      return null;
    }

    if (typeof value !== 'string') {

      throw new Error('Invalid text field');

    }

    return value.trim() || null;

  }


  private readNumber(
    value: unknown,
    minimum: number,
    maximum: number,
    integerOnly = false
  ): number | null {

    if (
      value === null ||
      value === undefined
    ) {
      return null;
    }

    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      value < minimum ||
      value > maximum ||
      (
        integerOnly &&
        !Number.isInteger(value)
      )
    ) {

      throw new Error('Invalid numeric plan field');

    }

    return value;

  }


  private readStringList(
    value: unknown
  ): string[] {

    if (
      value === null ||
      value === undefined
    ) {
      return [];
    }

    if (!Array.isArray(value)) {

      throw new Error('Invalid learning preferences');

    }

    const result: string[] = [];

    for (const item of value) {

      if (typeof item !== 'string') {

        throw new Error('Invalid learning preference');

      }

      const cleaned = item.trim();

      if (cleaned) {

        result.push(cleaned);

      }

    }

    return [...new Set(result)];

  }


  private readPreferences(
    value: unknown
  ): Record<string, string> {

    if (
      value === null ||
      value === undefined
    ) {
      return {};
    }

    if (
      typeof value !== 'object' ||
      Array.isArray(value)
    ) {

      throw new Error('Invalid preferences object');

    }

    const entries: [string, string][] = [];

    for (const [key, item] of Object.entries(value)) {

      if (
        key === '__proto__' ||
        key === 'constructor' ||
        key === 'prototype'
      ) {

        throw new Error('Invalid preference key');

      }

      if (typeof item !== 'string') {

        throw new Error('Invalid preference value');

      }

      if (key.trim() && item.trim()) {

        entries.push([
          key.trim(),
          item.trim()
        ]);

      }

    }

    return Object.fromEntries(entries);

  }


  // ==========================================
  // CHAT ERROR HANDLING
  // ==========================================

  private resolveChatError(
    error: unknown
  ): string {

    if (!(error instanceof HttpErrorResponse)) {

      return (
        "I couldn't process that response. " +
        "Please try again."
      );

    }

    switch (error.status) {

      case 0:

        return (
          "I'm having trouble connecting right now. " +
          "Please check your connection and try again."
        );

      case 400:

        return (
          "I couldn't process that message. " +
          "Please check your question and try again."
        );

      case 401:

        return (
          "Your session is no longer available. " +
          "Please sign in again to continue."
        );

      case 403:

        return (
          "You don't have permission to perform " +
          "that operation."
        );

      case 409:

        return (
          "Another request may still be active, " +
          "or this conversation has changed. " +
          "Please try again in a moment."
        );

      case 429:

        return (
          "You've reached a temporary usage or " +
          "conversation limit. Please try again later."
        );

      case 502:
      case 503:
      case 504:

        return (
          "I'm temporarily unavailable. " +
          "Please try again in a moment."
        );

      default:

        return (
          "Something went wrong while answering " +
          "your question. Please try again."
        );

    }

  }


  // ==========================================
  // CLEAR ERROR HANDLING
  // ==========================================

  private resolveClearError(
    error: unknown
  ): string {

    if (error instanceof HttpErrorResponse) {

      switch (error.status) {

        case 401:

          return (
            "Your session has expired. " +
            "Please sign in again."
          );

        case 403:

          return (
            "You don't have permission to clear " +
            "this conversation."
          );

        case 0:

          return (
            "Unable to confirm that the conversation " +
            "was cleared. Check your connection " +
            "and try clearing it again."
          );

      }

    }

    return (
      "Unable to confirm that the conversation " +
      "was cleared. Please try again."
    );

  }


  // ==========================================
  // LEARNING PLAN ERROR HANDLING
  // ==========================================

  private resolvePlanError(
    error: unknown
  ): string {

    if (error instanceof HttpErrorResponse) {

      switch (error.status) {

        case 0:

          return (
            "Unable to retrieve your learning plan. " +
            "Please check your connection and try again."
          );

        case 401:

          return (
            "Your session has expired. " +
            "Please sign in again."
          );

        case 403:

          return (
            "You don't have permission to access " +
            "this learning plan."
          );

        case 409:

          return (
            "Your conversation has changed. " +
            "Please try again."
          );

        case 429:

          return (
            "Too many requests. " +
            "Please try again in a moment."
          );

      }

    }

    return (
      "I couldn't prepare your learning plan. " +
      "Please try again."
    );

  }


  // ==========================================
  // ADD MESSAGE
  // ==========================================

  private addMessage(
    message: IshMessage
  ): void {

    if (this.destroyed) {
      return;
    }

    this.messages.update(current => [

      ...current,

      message

    ]);

  }

}