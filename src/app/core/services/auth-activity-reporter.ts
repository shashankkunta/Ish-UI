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
  AuthActivityEvent,
  AuthActivityReporterState,
  AuthActivityReporterStatus,
  AuthActivityReportResult
} from '../models/auth-inactivity.models';


// ==========================================
// ACTIVITY REPORT HANDLER
// ==========================================

export type AuthActivityReportHandler = (

  signal: AbortSignal

) => Promise<AuthActivityReportResult>;


// ==========================================
// ACTIVITY REPORTER SERVICE
// ==========================================

@Injectable({
  providedIn: 'root'
})
export class AuthActivityReporter
  implements OnDestroy {

  private readonly isBrowser =
    isPlatformBrowser(inject(PLATFORM_ID));

  private readonly config =
    AUTH_INACTIVITY_CONFIG;


  // ========================================
  // REPORTING POLICY
  // ========================================

  private readonly maximumActivityAgeMs =
    90_000;


  // ========================================
  // INTERNAL STATE
  // ========================================

  private handler:
    AuthActivityReportHandler | null = null;

  private pendingActivity:
    AuthActivityEvent | null = null;

  private timerId:
    ReturnType<typeof setTimeout> | null = null;

  private activeController:
    AbortController | null = null;

  private activeRequest:
    Promise<AuthActivityReportResult> | null = null;

  private lastAttemptAt: number | null = null;

  private lastSuccessfulReportAt:
    number | null = null;

  private retryNotBefore = 0;

  private retryCount = 0;

  private generation = 0;

  private paused = false;

  private destroyed = false;


  // ========================================
  // REACTIVE REPORTER STATE
  // ========================================

  private readonly reporterState =
    signal<AuthActivityReporterState>({

      status: 'stopped',

      lastReportedAt: null,

      pendingActivityAt: null,

      nextReportAt: null,

      retryAttempt: 0

    });

  readonly state =
    this.reporterState.asReadonly();

  readonly status = computed(() =>

    this.state().status

  );

  readonly lastReportedAt = computed(() =>

    this.state().lastReportedAt

  );

  readonly pendingActivityAt = computed(() =>

    this.state().pendingActivityAt

  );

  readonly nextReportAt = computed(() =>

    this.state().nextReportAt

  );

  readonly retryAttempt = computed(() =>

    this.state().retryAttempt

  );

  readonly isReporting = computed(() =>

    this.status() === 'reporting'

  );

  readonly isPaused = computed(() =>

    this.status() === 'paused'

  );


  // ========================================
  // START REPORTER
  // ========================================

  start(
    handler: AuthActivityReportHandler
  ): void {

    if (
      !this.isBrowser ||
      this.destroyed
    ) {

      return;

    }

    this.stop();

    this.handler = handler;

    this.paused = false;

    this.updateState('idle');

  }


  // ========================================
  // ACCEPT MEANINGFUL ACTIVITY
  // ========================================

  acceptActivity(
    activity: AuthActivityEvent
  ): boolean {

    if (
      !this.handler ||
      this.destroyed ||
      this.paused ||
      !this.isDocumentVisible() ||
      !this.isActivityFresh(activity)
    ) {

      return false;

    }


    // Continue Session is handled through
    // the dedicated immediate reporting API.

    if (activity.source === 'session-warning') {

      return false;

    }


    // Keep only the latest pending activity.

    if (
      this.pendingActivity &&
      activity.timestamp <
        this.pendingActivity.timestamp
    ) {

      return false;

    }

    this.pendingActivity = {

      ...activity

    };

    this.updateState(

      this.status(),

      this.nextReportAt()

    );

    this.scheduleNextReport();

    return true;

  }


  // ========================================
  // PAUSE REPORTING
  // ========================================

  pause(): void {

    if (
      !this.handler ||
      this.destroyed
    ) {

      return;

    }

    this.paused = true;

    this.clearTimer();


    // Do not replay activity accumulated
    // before the application was paused.

    this.pendingActivity = null;

    this.retryCount = 0;

    this.retryNotBefore = 0;

    this.updateState('paused');

  }


  // ========================================
  // RESUME REPORTING
  // ========================================

  resume(): void {

    if (
      !this.handler ||
      this.destroyed ||
      !this.isDocumentVisible() ||
      !this.isNetworkAvailable()
    ) {

      return;

    }

    this.paused = false;

    this.scheduleNextReport();

  }


  // ========================================
  // SCHEDULE NEXT AUTOMATIC REPORT
  // ========================================

  private scheduleNextReport(): void {

    this.clearTimer();

    if (
      this.destroyed ||
      !this.handler
    ) {

      return;

    }

    if (this.paused) {

      this.updateState('paused');

      return;

    }

    if (this.activeRequest) {

      this.updateState('reporting');

      return;

    }

    if (
      !this.isDocumentVisible() ||
      !this.isNetworkAvailable()
    ) {

      this.pause();

      return;

    }

    if (
      !this.pendingActivity ||
      !this.isActivityFresh(
        this.pendingActivity
      )
    ) {

      this.pendingActivity = null;

      this.retryCount = 0;

      this.retryNotBefore = 0;

      this.updateState('idle');

      return;

    }

    const now = Date.now();

    const normalReportAt =
      this.lastAttemptAt === null

        ? now

        : this.lastAttemptAt +
          this.config.activityReportIntervalMs;


    // A bounded retry may occur before the
    // normal automatic reporting interval.

    const reportAt = Math.max(

      now,

      this.retryCount > 0

        ? this.retryNotBefore

        : normalReportAt

    );


    // Never schedule a report that would
    // execute after the activity becomes stale.

    if (
      reportAt >
      this.pendingActivity.timestamp +
        this.maximumActivityAgeMs
    ) {

      this.pendingActivity = null;

      this.retryCount = 0;

      this.retryNotBefore = 0;

      this.updateState('idle');

      return;

    }

    const generation = this.generation;

    this.updateState(

      this.retryCount > 0

        ? 'retry-wait'

        : 'scheduled',

      reportAt

    );

    this.timerId = setTimeout(() => {

      this.timerId = null;

      if (
        generation !== this.generation
      ) {

        return;

      }

      void this.executePendingReport();

    }, Math.max(0, reportAt - Date.now()));

  }


  // ========================================
  // EXECUTE PENDING AUTOMATIC REPORT
  // ========================================

  private async executePendingReport():
    Promise<void> {

    if (
      !this.handler ||
      this.destroyed ||
      this.paused ||
      this.activeRequest
    ) {

      return;

    }

    if (
      !this.isDocumentVisible() ||
      !this.isNetworkAvailable()
    ) {

      this.pause();

      return;

    }

    const activity = this.pendingActivity;

    if (
      !activity ||
      !this.isActivityFresh(activity)
    ) {

      this.pendingActivity = null;

      this.retryCount = 0;

      this.retryNotBefore = 0;

      this.updateState('idle');

      return;

    }

    this.pendingActivity = null;

    await this.executeReport(

      activity,

      false

    );

  }


  // ========================================
  // EXPLICIT CONTINUE SESSION
  // ========================================

  async reportImmediately(
    activity: AuthActivityEvent
  ): Promise<AuthActivityReportResult> {

    if (
      !this.handler ||
      this.destroyed ||
      this.paused ||
      !this.isDocumentVisible() ||
      !this.isActivityFresh(activity) ||
      activity.source !== 'session-warning' ||
      activity.type !== 'continue-session'
    ) {

      return {

        outcome: 'cancelled'

      };

    }

    if (!this.isNetworkAvailable()) {

      return {

        outcome: 'temporarily-unavailable'

      };

    }


    // Reuse an existing activity request
    // rather than issuing a concurrent one.

    if (this.activeRequest) {

      return this.activeRequest;

    }

    this.clearTimer();

    this.pendingActivity = null;

    this.retryCount = 0;

    this.retryNotBefore = 0;

    return this.executeReport(

      activity,

      true

    );

  }


  // ========================================
  // SINGLE-FLIGHT REPORT EXECUTION
  // ========================================

  private executeReport(

    activity: AuthActivityEvent,

    immediate: boolean

  ): Promise<AuthActivityReportResult> {

    if (this.activeRequest) {

      return this.activeRequest;

    }

    const handler = this.handler;

    if (
      !handler ||
      this.destroyed ||
      this.paused
    ) {

      return Promise.resolve({

        outcome: 'cancelled'

      });

    }

    const generation = this.generation;

    const controller = new AbortController();

    this.activeController = controller;

    this.lastAttemptAt = Date.now();

    this.updateState('reporting');


    // Defer execution so activeRequest is
    // assigned before the handler begins.

    const request: Promise<AuthActivityReportResult> =

      Promise.resolve()

        .then(async () => {

          if (
            controller.signal.aborted ||
            generation !== this.generation
          ) {

            return {

              outcome: 'cancelled'

            } as AuthActivityReportResult;

          }

          try {

            return await handler(

              controller.signal

            );

          } catch {

            return {

              outcome: controller.signal.aborted

                ? 'cancelled'

                : 'temporarily-unavailable'

            } as AuthActivityReportResult;

          }

        })

        .then(result => {

          if (
            controller.signal.aborted ||
            generation !== this.generation ||
            this.destroyed
          ) {

            return {

              outcome: 'cancelled'

            } as AuthActivityReportResult;

          }

          this.handleReportResult(

            result,

            activity,

            immediate

          );

          return result;

        })

        .finally(() => {

          if (this.activeRequest === request) {

            this.activeRequest = null;

          }

          if (
            this.activeController === controller
          ) {

            this.activeController = null;

          }

          if (
            !this.destroyed &&
            this.handler
          ) {

            this.scheduleNextReport();

          }

        });

    this.activeRequest = request;

    return request;

  }


  // ========================================
  // PROCESS BACKEND REPORT RESULT
  // ========================================

  private handleReportResult(

    result: AuthActivityReportResult,

    activity: AuthActivityEvent,

    immediate: boolean

  ): void {

    switch (result.outcome) {

      case 'reported':

        this.lastSuccessfulReportAt =
          Date.now();

        this.retryCount = 0;

        this.retryNotBefore = 0;

        return;


      case 'session-expired':

        this.stop();

        return;


      case 'cancelled':

        this.retryCount = 0;

        this.retryNotBefore = 0;

        return;


      case 'temporarily-unavailable':

        if (
          immediate ||
          this.paused ||
          !this.isActivityFresh(activity)
        ) {

          this.retryCount = 0;

          this.retryNotBefore = 0;

          return;

        }

        this.prepareRetry(activity);

        return;

    }

  }


  // ========================================
  // PREPARE BOUNDED RETRY
  // ========================================

  private prepareRetry(
    activity: AuthActivityEvent
  ): void {

    const nextAttempt =
      this.retryCount + 1;

    if (
      nextAttempt >
        this.config.maximumRetryAttempts
    ) {

      this.retryCount = 0;

      this.retryNotBefore = 0;

      return;

    }


    // Preserve newer activity if it arrived
    // while the failed request was executing.

    if (
      !this.pendingActivity ||
      activity.timestamp >
        this.pendingActivity.timestamp
    ) {

      this.pendingActivity = activity;

    }

    this.retryCount = nextAttempt;

    const delay = Math.min(

      this.config.maximumRetryDelayMs,

      this.config.initialRetryDelayMs *

        Math.pow(2, nextAttempt - 1)

    );

    this.retryNotBefore =

      Date.now() + delay;

  }


  // ========================================
  // VALIDATE ACTIVITY FRESHNESS
  // ========================================

  private isActivityFresh(
    activity: AuthActivityEvent
  ): boolean {

    const now = Date.now();

    return (

      Number.isSafeInteger(
        activity.timestamp
      ) &&

      activity.timestamp > 0 &&

      activity.timestamp <= now &&

      now - activity.timestamp <=
        this.maximumActivityAgeMs

    );

  }


  // ========================================
  // BROWSER AVAILABILITY
  // ========================================

  private isDocumentVisible(): boolean {

    return (

      this.isBrowser &&

      typeof document !== 'undefined' &&

      document.visibilityState === 'visible'

    );

  }

  private isNetworkAvailable(): boolean {

    return (

      this.isBrowser &&

      typeof navigator !== 'undefined' &&

      navigator.onLine !== false

    );

  }


  // ========================================
  // UPDATE REACTIVE STATE
  // ========================================

  private updateState(

    status: AuthActivityReporterStatus,

    nextReportAt: number | null = null

  ): void {

    this.reporterState.set({

      status,

      lastReportedAt:
        this.lastSuccessfulReportAt,

      pendingActivityAt:
        this.pendingActivity?.timestamp ??
        null,

      nextReportAt,

      retryAttempt:
        this.retryCount

    });

  }


  // ========================================
  // CLEAR SCHEDULED TIMER
  // ========================================

  private clearTimer(): void {

    if (this.timerId !== null) {

      clearTimeout(this.timerId);

      this.timerId = null;

    }

  }


  // ========================================
  // STOP ACTIVITY REPORTING
  // ========================================

  stop(): void {

    this.generation++;

    this.clearTimer();

    this.activeController?.abort();

    this.handler = null;

    this.pendingActivity = null;

    this.lastAttemptAt = null;

    this.lastSuccessfulReportAt = null;

    this.retryCount = 0;

    this.retryNotBefore = 0;

    this.paused = false;


    // Retain activeRequest until it settles.
    // This prevents overlapping requests
    // during stop and subsequent restart.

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