import {
  Injectable,
  OnDestroy,
  PLATFORM_ID,
  inject,
  computed,
  signal
} from '@angular/core';

import {
  isPlatformBrowser
} from '@angular/common';

import {
  AUTH_REFRESH_CONFIG,
  AuthSessionDeadlines,
  AuthRefreshSchedulerState,
  AuthCoordinatedRefreshResult
} from '../models/auth-coordination.models';


// ==========================================
// SCHEDULED REFRESH HANDLER
// ==========================================

export type AuthScheduledRefreshHandler = (

  signal: AbortSignal

) => Promise<AuthCoordinatedRefreshResult>;


// ==========================================
// PROACTIVE REFRESH SCHEDULER
// ==========================================

@Injectable({
  providedIn: 'root'
})
export class AuthRefreshScheduler
  implements OnDestroy {

  private readonly platformId =
    inject(PLATFORM_ID);

  private readonly isBrowser =
    isPlatformBrowser(this.platformId);


  // ========================================
  // CONFIGURATION
  // ========================================

  private readonly config =
    AUTH_REFRESH_CONFIG;

  private readonly maximumTimerDelayMs =
    2_147_483_647;


  // ========================================
  // INTERNAL STATE
  // ========================================

  private timerId:
    ReturnType<typeof setTimeout> | null =
      null;

  private deadlines:
    AuthSessionDeadlines | null =
      null;

  private refreshHandler:
    AuthScheduledRefreshHandler | null =
      null;

  private activeController:
    AbortController | null =
      null;

  private activeExecution:
    Promise<void> | null =
      null;

  private generation = 0;

  private destroyed = false;

  private paused = false;


  // ========================================
  // REACTIVE SCHEDULER STATE
  // ========================================

  private readonly schedulerState =
    signal<AuthRefreshSchedulerState>({

      status: 'stopped',

      nextRefreshAt: null,

      retryAttempt: 0

    });

  readonly state =
    this.schedulerState.asReadonly();

  readonly status = computed(() =>

    this.state().status

  );

  readonly nextRefreshAt = computed(() =>

    this.state().nextRefreshAt

  );

  readonly retryAttempt = computed(() =>

    this.state().retryAttempt

  );

  readonly isScheduled = computed(() =>

    this.status() === 'scheduled'

  );

  readonly isRefreshing = computed(() =>

    this.status() === 'refreshing'

  );

  readonly isPaused = computed(() =>

    this.status() === 'paused'

  );


  // ========================================
  // START REFRESH SCHEDULER
  // ========================================

  start(

    deadlines: AuthSessionDeadlines,

    handler: AuthScheduledRefreshHandler

  ): void {

    if (
      !this.isBrowser ||
      this.destroyed
    ) {
      return;
    }

    this.stop();

    if (!this.isValidDeadlines(deadlines)) {
      return;
    }

    this.deadlines = {
      ...deadlines
    };

    this.refreshHandler = handler;

    this.paused = this.isDocumentHidden();

    if (this.paused) {

      this.setState(
        'paused',
        null,
        0
      );

      return;

    }

    this.scheduleNextRefresh();

  }


  // ========================================
  // UPDATE SESSION DEADLINES
  // ========================================

  updateDeadlines(
    deadlines: AuthSessionDeadlines
  ): void {

    if (
      !this.isBrowser ||
      this.destroyed ||
      !this.refreshHandler
    ) {
      return;
    }

    if (!this.isValidDeadlines(deadlines)) {

      this.stop();

      return;

    }

    const previous = this.deadlines;

    const accessDeadlineChanged =

      previous?.accessTokenExpiresAt !==
      deadlines.accessTokenExpiresAt;

    this.deadlines = {
      ...deadlines
    };

    if (!this.isSessionEligible()) {

      this.stop();

      return;

    }

    // Do not interrupt an active refresh.
    // Its completion will schedule the next
    // operation using the latest deadlines.

    if (this.activeExecution) {
      return;
    }

    if (this.paused) {
      return;
    }

    // An activity update must not reset
    // an existing refresh retry sequence.

    if (
      !accessDeadlineChanged &&
      this.status() === 'retry-wait'
    ) {

      const retryAt =
        this.nextRefreshAt();

      if (
        retryAt !== null &&
        retryAt >= this.getSessionDeadline()
      ) {

        this.stop();

      }

      return;

    }

    this.scheduleNextRefresh();

  }


  // ========================================
  // PAUSE SCHEDULER
  // ========================================

  pause(): void {

    if (
      this.destroyed ||
      !this.refreshHandler
    ) {
      return;
    }

    this.paused = true;

    this.clearTimer();

    // An already executing refresh is
    // allowed to settle normally.

    if (this.activeExecution) {
      return;
    }

    this.setState(

      'paused',

      null,

      this.retryAttempt()

    );

  }


  // ========================================
  // RESUME SCHEDULER
  // ========================================

  resume(): void {

    if (
      !this.isBrowser ||
      this.destroyed ||
      !this.refreshHandler ||
      !this.deadlines
    ) {
      return;
    }

    if (this.isDocumentHidden()) {

      this.pause();

      return;

    }

    this.paused = false;

    if (!this.isSessionEligible()) {

      this.stop();

      return;

    }

    if (this.activeExecution) {
      return;
    }

    const attempt = this.retryAttempt();

    if (attempt > 0) {

      this.scheduleRetry(attempt);

      return;

    }

    this.scheduleNextRefresh();

  }


  // ========================================
  // SCHEDULE NEXT PROACTIVE REFRESH
  // ========================================

  private scheduleNextRefresh(): void {

    this.clearTimer();

    if (
      this.destroyed ||
      !this.deadlines ||
      !this.refreshHandler
    ) {
      return;
    }

    if (!this.isSessionEligible()) {

      this.stop();

      return;

    }

    if (
      this.paused ||
      this.isDocumentHidden()
    ) {

      this.pause();

      return;

    }

    if (this.activeExecution) {
      return;
    }

    const now = Date.now();

    const remainingAccessTime =

      this.deadlines.accessTokenExpiresAt -
      now;

    // Adapt the buffer for unusually
    // short-lived access tokens.

    const effectiveBuffer = Math.min(

      this.config.refreshBufferMs,

      Math.max(

        this.config.minimumDelayMs,

        Math.floor(
          remainingAccessTime / 2
        )

      )

    );

    const refreshAt = Math.max(

      now + this.config.minimumDelayMs,

      this.deadlines.accessTokenExpiresAt -
        effectiveBuffer

    );

    // Never schedule refresh at or after
    // the idle or absolute deadline.

    if (
      refreshAt >= this.getSessionDeadline()
    ) {

      this.stop();

      return;

    }

    this.scheduleTimer(

      refreshAt,

      'scheduled',

      0

    );

  }


  // ========================================
  // SCHEDULE BOUNDED RETRY
  // ========================================

  private scheduleRetry(
    attempt: number
  ): void {

    this.clearTimer();

    if (
      this.destroyed ||
      !this.refreshHandler ||
      !this.deadlines
    ) {
      return;
    }

    if (
      attempt >
      this.config.maximumRetryAttempts
    ) {

      this.stop();

      return;

    }

    if (!this.isSessionEligible()) {

      this.stop();

      return;

    }

    if (
      this.paused ||
      this.isDocumentHidden()
    ) {

      this.paused = true;

      this.setState(

        'paused',

        null,

        attempt

      );

      return;

    }

    const delay = Math.min(

      this.config.maximumRetryDelayMs,

      this.config.initialRetryDelayMs *
        Math.pow(2, attempt - 1)

    );

    const retryAt =
      Date.now() + delay;

    if (
      retryAt >= this.getSessionDeadline()
    ) {

      this.stop();

      return;

    }

    this.scheduleTimer(

      retryAt,

      'retry-wait',

      attempt

    );

  }


  // ========================================
  // CREATE SCHEDULER TIMER
  // ========================================

  private scheduleTimer(

    targetTime: number,

    status: 'scheduled' | 'retry-wait',

    attempt: number

  ): void {

    this.clearTimer();

    const generation =
      this.generation;

    const delay = Math.min(

      this.maximumTimerDelayMs,

      Math.max(

        0,

        targetTime - Date.now()

      )

    );

    this.setState(

      status,

      targetTime,

      attempt

    );

    this.timerId = setTimeout(() => {

      this.timerId = null;

      if (
        !this.isCurrentGeneration(generation)
      ) {
        return;
      }

      // Re-arm long timers instead of
      // executing before the target time.

      if (Date.now() < targetTime) {

        this.scheduleTimer(

          targetTime,

          status,

          attempt

        );

        return;

      }

      this.beginScheduledRefresh(
        generation,
        attempt
      );

    }, delay);

  }


  // ========================================
  // BEGIN SCHEDULED REFRESH
  // ========================================

  private beginScheduledRefresh(

    generation: number,

    attempt: number

  ): void {

    if (
      !this.isCurrentGeneration(generation) ||
      !this.refreshHandler ||
      !this.deadlines
    ) {
      return;
    }

    if (
      this.paused ||
      this.isDocumentHidden()
    ) {

      this.pause();

      return;

    }

    if (!this.isSessionEligible()) {

      this.stop();

      return;

    }

    // A previous generation may still be
    // settling after cancellation.

    if (this.activeExecution) {

      this.scheduleTimer(

        Date.now() +
          this.config.minimumDelayMs,

        attempt > 0
          ? 'retry-wait'
          : 'scheduled',

        attempt

      );

      return;

    }

    const controller =
      new AbortController();

    const handler =
      this.refreshHandler;

    const previousAccessDeadline =
      this.deadlines.accessTokenExpiresAt;

    this.activeController =
      controller;

    this.setState(

      'refreshing',

      null,

      attempt

    );

    // Defer execution so activeExecution
    // is assigned before the handler runs.

    const execution = Promise.resolve()

      .then(async () => {

        if (
          controller.signal.aborted ||
          !this.isCurrentGeneration(generation)
        ) {
          return;
        }

        await this.executeScheduledRefresh(

          handler,

          controller,

          generation,

          attempt,

          previousAccessDeadline

        );

      });

    this.activeExecution =
      execution;

    void execution.finally(() => {

      if (
        this.activeExecution === execution
      ) {

        this.activeExecution = null;

      }

      if (
        this.activeController === controller
      ) {

        this.activeController = null;

      }

      if (
        this.destroyed ||
        !this.refreshHandler ||
        !this.deadlines
      ) {
        return;
      }

      if (
        !this.isCurrentGeneration(generation)
      ) {

        // A new session was started while
        // the previous refresh was settling.

        if (!this.paused) {

          this.scheduleNextRefresh();

        }

        return;

      }

      this.continueScheduling();

    }).catch(() => {

      // Prevent an unhandled rejection from
      // the internal completion callback.

      if (
        this.isCurrentGeneration(generation)
      ) {

        this.stop();

      }

    });

  }


  // ========================================
  // EXECUTE SCHEDULED REFRESH
  // ========================================

  private async executeScheduledRefresh(

    handler: AuthScheduledRefreshHandler,

    controller: AbortController,

    generation: number,

    attempt: number,

    previousAccessDeadline: number

  ): Promise<void> {

    try {

      const result = await handler(
        controller.signal
      );

      if (
        controller.signal.aborted ||
        !this.isCurrentGeneration(generation)
      ) {
        return;
      }

      switch (result.outcome) {

        case 'refreshed':

        case 'already-refreshed':

          // A successful refresh must
          // provide updated session metadata
          // through updateDeadlines().

          if (

            !this.deadlines ||

            this.deadlines.accessTokenExpiresAt <=
              previousAccessDeadline ||

            this.deadlines.accessTokenExpiresAt <=
              Date.now()

          ) {

            this.markRetry(
              attempt + 1
            );

            return;

          }

          this.setState(

            'scheduled',

            null,

            0

          );

          return;


        case 'temporarily-unavailable':

          this.markRetry(
            attempt + 1
          );

          return;


        case 'session-expired':

        case 'cancelled':

          this.stop();

          return;

      }

    } catch {

      if (
        controller.signal.aborted ||
        !this.isCurrentGeneration(generation)
      ) {
        return;
      }

      // Unexpected execution failures
      // are not proof of session expiration.

      this.markRetry(
        attempt + 1
      );

    }

  }


  // ========================================
  // MARK RETRY STATE
  // ========================================

  private markRetry(
    attempt: number
  ): void {

    if (
      attempt >
      this.config.maximumRetryAttempts
    ) {

      this.stop();

      return;

    }

    this.setState(

      'retry-wait',

      null,

      attempt

    );

  }


  // ========================================
  // CONTINUE AFTER REFRESH COMPLETION
  // ========================================

  private continueScheduling(): void {

    if (!this.isSessionEligible()) {

      this.stop();

      return;

    }

    const attempt =
      this.retryAttempt();

    if (
      this.paused ||
      this.isDocumentHidden()
    ) {

      this.paused = true;

      this.setState(

        'paused',

        null,

        attempt

      );

      return;

    }

    if (attempt > 0) {

      this.scheduleRetry(attempt);

      return;

    }

    this.scheduleNextRefresh();

  }


  // ========================================
  // CHECK SESSION ELIGIBILITY
  // ========================================

  private isSessionEligible(): boolean {

    if (
      !this.deadlines ||
      !this.isValidDeadlines(this.deadlines)
    ) {
      return false;
    }

    return (

      Date.now() <
      this.getSessionDeadline()

    );

  }


  // ========================================
  // GET EARLIEST SESSION DEADLINE
  // ========================================

  private getSessionDeadline(): number {

    if (!this.deadlines) {
      return 0;
    }

    return Math.min(

      this.deadlines.idleExpiresAt,

      this.deadlines.expiresAt

    );

  }


  // ========================================
  // VALIDATE SESSION DEADLINES
  // ========================================

  private isValidDeadlines(

    deadlines: AuthSessionDeadlines

  ): boolean {

    return (

      Number.isSafeInteger(
        deadlines.accessTokenExpiresAt
      ) &&

      Number.isSafeInteger(
        deadlines.idleExpiresAt
      ) &&

      Number.isSafeInteger(
        deadlines.expiresAt
      ) &&

      deadlines.accessTokenExpiresAt > 0 &&

      deadlines.idleExpiresAt > 0 &&

      deadlines.expiresAt > 0

    );

  }


  // ========================================
  // CHECK BROWSER VISIBILITY
  // ========================================

  private isDocumentHidden(): boolean {

    if (
      !this.isBrowser ||
      typeof document === 'undefined'
    ) {
      return true;
    }

    return document.visibilityState ===
      'hidden';

  }


  // ========================================
  // CHECK SCHEDULER GENERATION
  // ========================================

  private isCurrentGeneration(

    generation: number

  ): boolean {

    return (

      !this.destroyed &&

      generation === this.generation

    );

  }


  // ========================================
  // UPDATE REACTIVE STATE
  // ========================================

  private setState(

    status: AuthRefreshSchedulerState['status'],

    nextRefreshAt: number | null,

    retryAttempt: number

  ): void {

    this.schedulerState.set({

      status,

      nextRefreshAt,

      retryAttempt

    });

  }


  // ========================================
  // CLEAR ACTIVE TIMER
  // ========================================

  private clearTimer(): void {

    if (this.timerId === null) {
      return;
    }

    clearTimeout(this.timerId);

    this.timerId = null;

  }


  // ========================================
  // STOP REFRESH SCHEDULER
  // ========================================

  stop(): void {

    this.generation++;

    this.clearTimer();

    this.activeController?.abort();

    this.deadlines = null;

    this.refreshHandler = null;

    this.paused = false;

    // Keep activeExecution until the
    // underlying operation actually settles.

    this.setState(

      'stopped',

      null,

      0

    );

  }


  // ========================================
  // DESTROY SERVICE
  // ========================================

  ngOnDestroy(): void {

    if (this.destroyed) {
      return;
    }

    this.destroyed = true;

    this.stop();

  }

}