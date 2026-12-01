import {
  Injectable,
  OnDestroy,
  PLATFORM_ID,
  computed,
  inject,
  signal
} from '@angular/core';

import {
  isPlatformBrowser
} from '@angular/common';

import {
  AUTH_INACTIVITY_CONFIG,
  AuthInactivityDeadlines,
  AuthInactivityState,
  AuthInactivityStatus,
  AuthInactivityWarning,
  AuthInactivityExpirationReason,
  AuthSessionDeadlineType
} from '../models/auth-inactivity.models';


// ==========================================
// DEADLINE VALIDATION RESULT
// ==========================================

export type AuthDeadlineValidationResult =

  | {

      readonly outcome: 'valid';

      readonly deadlines:
        AuthInactivityDeadlines;

    }

  | {

      readonly outcome: 'expired';

      readonly reason:
        AuthInactivityExpirationReason;

    }

  | {

      readonly outcome:

        | 'temporarily-unavailable'

        | 'cancelled';

    };


// ==========================================
// DEADLINE VALIDATION HANDLER
// ==========================================

export type AuthDeadlineValidationHandler = (

  reason: AuthInactivityExpirationReason,

  signal: AbortSignal

) => Promise<AuthDeadlineValidationResult>;


// ==========================================
// INACTIVITY MONITOR SERVICE
// ==========================================

@Injectable({
  providedIn: 'root'
})
export class AuthInactivityMonitor
  implements OnDestroy {

  private readonly isBrowser =
    isPlatformBrowser(inject(PLATFORM_ID));

  private readonly config =
    AUTH_INACTIVITY_CONFIG;


  // ========================================
  // INTERNAL STATE
  // ========================================

  private deadlines:
    AuthInactivityDeadlines | null = null;

  private validationHandler:
    AuthDeadlineValidationHandler | null = null;

  private timerId:
    ReturnType<typeof setTimeout> | null = null;

  private activeController:
    AbortController | null = null;

  private activeValidation:
    Promise<void> | null = null;

  private generation = 0;

  private deadlineRevision = 0;

  private destroyed = false;

  private extending = false;

  private retryCount = 0;

  private retryNotBefore = 0;


  // ========================================
  // REACTIVE MONITOR STATE
  // ========================================

  private readonly monitorState =
    signal<AuthInactivityState>({

      status: 'stopped',

      idleExpiresAt: null,

      expiresAt: null,

      effectiveExpiresAt: null,

      remainingMs: null,

      warning: null,

      expirationReason: null

    });

  readonly state =
    this.monitorState.asReadonly();

  readonly status = computed(() =>

    this.state().status

  );

  readonly warning = computed(() =>

    this.state().warning

  );

  readonly remainingMs = computed(() =>

    this.state().remainingMs

  );

  readonly remainingSeconds = computed(() =>

    Math.ceil(

      (this.remainingMs() ?? 0) / 1000

    )

  );

  readonly effectiveExpiresAt = computed(() =>

    this.state().effectiveExpiresAt

  );

  readonly expirationReason = computed(() =>

    this.state().expirationReason

  );

  readonly isWarning = computed(() =>

    this.status() === 'warning'

  );

  readonly isExtending = computed(() =>

    this.status() === 'extending'

  );

  readonly isValidating = computed(() =>

    this.status() === 'validating'

  );

  readonly isExpired = computed(() =>

    this.status() === 'expired'

  );

  readonly isUnavailable = computed(() =>

    this.status() === 'unavailable'

  );

  readonly canExtendSession = computed(() =>

    this.status() === 'warning' &&

    this.warning()?.canExtendSession === true

  );


  // ========================================
  // START SESSION MONITORING
  // ========================================

  start(

    deadlines: AuthInactivityDeadlines,

    handler: AuthDeadlineValidationHandler

  ): void {

    if (
      !this.isBrowser ||
      this.destroyed
    ) {

      return;

    }

    this.assertValidDeadlines(deadlines);

    this.stop();

    this.deadlines = {

      ...deadlines

    };

    this.validationHandler = handler;
    this.evaluateDeadlines();

  }


  // ========================================
  // UPDATE AUTHORITATIVE DEADLINES
  // ========================================

  updateDeadlines(
    deadlines: AuthInactivityDeadlines
  ): void {

    if (
      this.destroyed ||
      !this.validationHandler ||
      this.status() === 'expired'
    ) {

      return;

    }

    this.assertValidDeadlines(deadlines);

    const changed =

      this.deadlines?.idleExpiresAt !==
        deadlines.idleExpiresAt ||

      this.deadlines?.expiresAt !==
        deadlines.expiresAt;

    this.deadlines = {

      ...deadlines

    };

    if (changed) {

      this.deadlineRevision++;

      this.retryCount = 0;

      this.retryNotBefore = 0;

    }

    this.evaluateDeadlines();

  }


  // ========================================
  // RECHECK AFTER BROWSER RECOVERY
  // ========================================

  recheck(): void {

    if (
      this.destroyed ||
      !this.deadlines ||
      !this.validationHandler ||
      this.status() === 'expired'
    ) {

      return;

    }

    this.retryCount = 0;

    this.retryNotBefore = 0;

    this.evaluateDeadlines();

  }


  // ========================================
  // BEGIN EXPLICIT SESSION EXTENSION
  // ========================================

  beginExtension(): boolean {

    if (
      this.destroyed ||
      this.extending ||
      this.activeValidation ||
      !this.deadlines ||
      !this.canExtendSession() ||
      Date.now() >= this.getEffectiveDeadline()
    ) {

      return false;

    }

    this.extending = true;

    this.evaluateDeadlines();

    return true;

  }


  // ========================================
  // COMPLETE SESSION EXTENSION
  // ========================================

  completeExtension(
    deadlines: AuthInactivityDeadlines
  ): void {

    if (
      this.destroyed ||
      !this.extending ||
      !this.validationHandler
    ) {

      return;

    }

    this.assertValidDeadlines(deadlines);

    this.extending = false;

    this.updateDeadlines(deadlines);

  }


  // ========================================
  // CANCEL SESSION EXTENSION
  // ========================================

  cancelExtension(): void {

    if (!this.extending) {

      return;

    }

    this.extending = false;

    this.evaluateDeadlines();

  }


  // ========================================
  // CENTRAL DEADLINE EVALUATION
  // ========================================

  private evaluateDeadlines(): void {

    this.clearTimer();

    if (
      this.destroyed ||
      !this.deadlines ||
      !this.validationHandler ||
      this.status() === 'expired'
    ) {

      return;

    }

    const now = Date.now();

    const effectiveDeadline =
      this.getEffectiveDeadline();

    const remainingMs = Math.max(

      0,

      effectiveDeadline - now

    );


    // Do not assume a local deadline
    // proves server-side expiration.

    if (remainingMs === 0) {

      if (this.activeValidation) {

        this.updateState('validating');

        return;

      }

      if (this.extending) {

        this.updateState('extending');

        this.scheduleEvaluation(
          this.config.countdownIntervalMs
        );

        return;

      }

      this.handleReachedDeadline();

      return;

    }


    // A validation request may still
    // be settling after metadata changes.

    if (this.activeValidation) {

      this.updateState('validating');

      return;

    }


    // Preserve extension state while
    // Continue Session is executing.

    if (this.extending) {

      this.updateState('extending');

      this.scheduleEvaluation(
        this.config.countdownIntervalMs
      );

      return;

    }


    // Enter the warning window.

    if (
      remainingMs <=
        this.config.warningBeforeExpiryMs
    ) {

      this.updateState('warning');

      this.scheduleEvaluation(

        Math.min(

          remainingMs,

          this.config.countdownIntervalMs

        )

      );

      return;

    }


    // Normal active session.

    this.updateState('active');

    const untilWarning =

      remainingMs -
      this.config.warningBeforeExpiryMs;

    this.scheduleEvaluation(

      Math.min(

        untilWarning,

        this.config.countdownIntervalMs

      )

    );

  }


  // ========================================
  // HANDLE REACHED SESSION DEADLINE
  // ========================================

  private handleReachedDeadline(): void {

    if (
      !this.deadlines ||
      !this.validationHandler ||
      this.activeValidation
    ) {

      return;

    }

    if (
      this.retryCount >
        this.config.maximumRetryAttempts
    ) {

      this.updateState('unavailable');

      return;

    }

    const now = Date.now();

    if (now < this.retryNotBefore) {

      this.updateState('unavailable');

      this.scheduleEvaluation(

        this.retryNotBefore - now

      );

      return;

    }

    this.beginDeadlineValidation();

  }


  // ========================================
  // VALIDATE DEADLINE WITH BACKEND
  // ========================================

  private beginDeadlineValidation(): void {

    const handler = this.validationHandler;

    if (
      !handler ||
      !this.deadlines ||
      this.activeValidation ||
      this.destroyed
    ) {

      return;

    }

    const generation = this.generation;

    const revision = this.deadlineRevision;

    const reason = this.getExpirationReason();

    const controller = new AbortController();

    this.activeController = controller;

    this.updateState('validating');

    const execution = Promise.resolve()

      .then(async () => {

        if (
          controller.signal.aborted ||
          generation !== this.generation
        ) {

          return;

        }

        let result: AuthDeadlineValidationResult;

        try {

          result = await handler(

            reason,

            controller.signal

          );

        } catch {

          result = {

            outcome: controller.signal.aborted

              ? 'cancelled'

              : 'temporarily-unavailable'

          };

        }

        if (
          this.destroyed ||
          controller.signal.aborted ||
          generation !== this.generation ||
          revision !== this.deadlineRevision
        ) {

          return;

        }

        this.applyValidationResult(result);

      })

      .finally(() => {

        if (
          this.activeValidation === execution
        ) {

          this.activeValidation = null;

        }

        if (
          this.activeController === controller
        ) {

          this.activeController = null;

        }

        if (
          !this.destroyed &&
          this.validationHandler &&
          this.status() !== 'expired'
        ) {

          this.evaluateDeadlines();

        }

      });

    this.activeValidation = execution;

    void execution.catch(() => {

      if (
        !this.destroyed &&
        generation === this.generation &&
        this.validationHandler
      ) {

        this.clearTimer();

        this.updateState('unavailable');

      }

    });

  }


  // ========================================
  // PROCESS VALIDATION RESULT
  // ========================================

  private applyValidationResult(
    result: AuthDeadlineValidationResult
  ): void {

    switch (result.outcome) {

      case 'valid': {

        this.assertValidDeadlines(
          result.deadlines
        );

        this.deadlines = {

          ...result.deadlines

        };

        this.deadlineRevision++;

        if (
          this.getEffectiveDeadline() >
            Date.now()
        ) {

          this.retryCount = 0;

          this.retryNotBefore = 0;

        } else {

          // Avoid a tight validation loop
          // if returned deadlines are
          // already in the past.

          this.prepareRetry();

        }

        return;

      }


      case 'expired':

        this.markExpired(result.reason);

        return;


      case 'temporarily-unavailable':

        this.prepareRetry();

        return;


      case 'cancelled':

        // Wait for explicit revalidation
        // or updated session metadata.

        this.retryCount =

          this.config.maximumRetryAttempts + 1;

        this.updateState('unavailable');

        return;

    }

  }


  // ========================================
  // PREPARE BOUNDED VALIDATION RETRY
  // ========================================

  private prepareRetry(): void {

    this.retryCount++;

    if (
      this.retryCount >
        this.config.maximumRetryAttempts
    ) {

      this.updateState('unavailable');

      return;

    }

    const delay = Math.min(

      this.config.maximumRetryDelayMs,

      this.config.initialRetryDelayMs *

        Math.pow(2, this.retryCount - 1)

    );

    this.retryNotBefore =

      Date.now() + delay;

    this.updateState('unavailable');

  }


  // ========================================
  // MARK CONFIRMED SESSION EXPIRATION
  // ========================================

  markExpired(
    reason: AuthInactivityExpirationReason
  ): void {

    if (
      this.destroyed ||
      !this.deadlines
    ) {

      return;

    }

    this.clearTimer();

    this.generation++;

    this.activeController?.abort();

    this.extending = false;

    this.retryCount = 0;

    this.retryNotBefore = 0;

    this.updateState(

      'expired',

      reason

    );

  }


  // ========================================
  // CALCULATE EFFECTIVE DEADLINE
  // ========================================

  private getEffectiveDeadline(): number {

    if (!this.deadlines) {

      return 0;

    }

    return Math.min(

      this.deadlines.idleExpiresAt,

      this.deadlines.expiresAt

    );

  }


  // ========================================
  // DETERMINE LIMITING DEADLINE TYPE
  // ========================================

  private getDeadlineType():
    AuthSessionDeadlineType {

    if (!this.deadlines) {

      return 'absolute';

    }

    return (

      this.deadlines.idleExpiresAt <
        this.deadlines.expiresAt

        ? 'idle'

        : 'absolute'

    );

  }


  // ========================================
  // DETERMINE EXPIRATION REASON
  // ========================================

  private getExpirationReason():
    AuthInactivityExpirationReason {

    return this.getDeadlineType() === 'idle'

      ? 'idle-timeout'

      : 'absolute-timeout';

  }


  // ========================================
  // BUILD WARNING METADATA
  // ========================================

  private buildWarning(

    remainingMs: number

  ): AuthInactivityWarning {

    const deadlineType =
      this.getDeadlineType();

    return {

      deadlineType,

      expiresAt:
        this.getEffectiveDeadline(),

      remainingMs,

      canExtendSession:

        deadlineType === 'idle' &&

        remainingMs > 0 &&

        !this.extending

    };

  }


  // ========================================
  // UPDATE REACTIVE MONITOR STATE
  // ========================================

  private updateState(

    status: AuthInactivityStatus,

    reason:
      AuthInactivityExpirationReason | null =
        null

  ): void {

    const deadlines = this.deadlines;

    const effectiveExpiresAt = deadlines

      ? this.getEffectiveDeadline()

      : null;

    const remainingMs =

      effectiveExpiresAt === null

        ? null

        : Math.max(

            0,

            effectiveExpiresAt - Date.now()

          );

    const showWarning =

      status === 'warning' ||

      status === 'extending' ||

      status === 'validating' ||

      status === 'unavailable';

    this.monitorState.set({

      status,

      idleExpiresAt:
        deadlines?.idleExpiresAt ?? null,

      expiresAt:
        deadlines?.expiresAt ?? null,

      effectiveExpiresAt,

      remainingMs,

      warning:

        showWarning && remainingMs !== null

          ? this.buildWarning(remainingMs)

          : null,

      expirationReason: reason

    });

  }


  // ========================================
  // VALIDATE SESSION DEADLINE METADATA
  // ========================================

  private assertValidDeadlines(
    deadlines: AuthInactivityDeadlines
  ): void {

    if (

      !Number.isSafeInteger(
        deadlines.idleExpiresAt
      ) ||

      !Number.isSafeInteger(
        deadlines.expiresAt
      ) ||

      deadlines.idleExpiresAt <= 0 ||

      deadlines.expiresAt <= 0 ||

      deadlines.idleExpiresAt >
        deadlines.expiresAt

    ) {

      throw new Error(

        'Invalid inactivity session deadlines.'

      );

    }

  }


  // ========================================
  // SCHEDULE DEADLINE EVALUATION
  // ========================================

  private scheduleEvaluation(
    delayMs: number
  ): void {

    this.clearTimer();

    const generation = this.generation;

    this.timerId = setTimeout(() => {

      this.timerId = null;

      if (
        generation !== this.generation ||
        this.destroyed
      ) {

        return;

      }

      this.evaluateDeadlines();

    }, Math.max(1, delayMs));

  }


  // ========================================
  // CLEAR MONITOR TIMER
  // ========================================

  private clearTimer(): void {

    if (this.timerId !== null) {

      clearTimeout(this.timerId);

      this.timerId = null;

    }

  }


  // ========================================
  // STOP SESSION MONITORING
  // ========================================

  stop(): void {

    this.generation++;

    this.deadlineRevision++;

    this.clearTimer();

    this.activeController?.abort();

    this.deadlines = null;

    this.validationHandler = null;

    this.extending = false;

    this.retryCount = 0;

    this.retryNotBefore = 0;


    // Retain activeValidation until
    // the existing operation settles.

    this.updateState('stopped');

  }


  // ========================================
  // SERVICE CLEANUP
  // ========================================

  ngOnDestroy(): void {

    if (this.destroyed) {

      return;

    }

    this.destroyed = true;

    this.stop();

  }

}