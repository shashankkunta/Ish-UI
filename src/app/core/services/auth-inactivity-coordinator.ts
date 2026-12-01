import {
  Injectable,
  OnDestroy,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  signal,
  untracked
} from '@angular/core';

import {
  DOCUMENT,
  isPlatformBrowser
} from '@angular/common';

import {
  MatDialog,
  MatDialogRef
} from '@angular/material/dialog';

import {
  Subscription
} from 'rxjs';

import {
  AuthActivityTracker
} from './auth-activity-tracker';

import {
  AuthActivityReporter,
  AuthActivityReportHandler
} from './auth-activity-reporter';

import {
  AuthInactivityMonitor,
  AuthDeadlineValidationHandler
} from './auth-inactivity-monitor';

import {
  AuthActivityEvent,
  AuthInactivityDeadlines,
  AuthInactivityExpirationReason,
  AuthInactivityStatus
} from '../models/auth-inactivity.models';

import {
  SessionExpirationDialog,
  SessionExpirationDialogAction,
  SessionExpirationDialogActionResult,
  SessionExpirationDialogData
} from '../../shared/components/session-expiration-dialog/session-expiration-dialog';


// ==========================================
// AUTHENTICATION CALLBACK CONTRACT
// ==========================================

export interface AuthInactivityCoordinatorHandlers {

  readonly reportActivity:
    AuthActivityReportHandler;

  readonly validateDeadline:
    AuthDeadlineValidationHandler;

  readonly signOut:
    () => Promise<void>;

  readonly signInAgain:
    () => Promise<void>;

  readonly expireSession: (

    reason: AuthInactivityExpirationReason

  ) => Promise<void>;

}


// ==========================================
// COORDINATOR SERVICE
// ==========================================

@Injectable({
  providedIn: 'root'
})
export class AuthInactivityCoordinator
  implements OnDestroy {

  private readonly isBrowser =
    isPlatformBrowser(inject(PLATFORM_ID));

  private readonly document =
    inject(DOCUMENT);

  private readonly tracker =
    inject(AuthActivityTracker);

  private readonly reporter =
    inject(AuthActivityReporter);

  private readonly monitor =
    inject(AuthInactivityMonitor);

  private readonly dialog =
    inject(MatDialog);


  // ========================================
  // INTERNAL COORDINATION STATE
  // ========================================

  private handlers:
    AuthInactivityCoordinatorHandlers |
    null = null;

  private activitySubscription:
    Subscription | null = null;

  private dialogRef:
    MatDialogRef<SessionExpirationDialog> |
    null = null;

  private dialogSubscription:
    Subscription | null = null;

  private generation = 0;

  private destroyed = false;

  private browserAvailable = false;

  private automaticExpirationAttempted =
    false;


  // ========================================
  // REACTIVE COORDINATOR STATE
  // ========================================

  private readonly runningState =
    signal(false);

  readonly isRunning =
    this.runningState.asReadonly();

  private readonly dialogOpenState =
    signal(false);

  readonly isDialogOpen =
    this.dialogOpenState.asReadonly();

  private readonly actionPendingState =
    signal(false);

  readonly isActionPending =
    this.actionPendingState.asReadonly();

  private readonly terminatingState =
    signal(false);

  readonly isTerminating =
    this.terminatingState.asReadonly();

  private readonly errorState =
    signal('');

  readonly errorMessage =
    this.errorState.asReadonly();

  readonly isWarning =
    this.monitor.isWarning;

  readonly remainingSeconds =
    this.monitor.remainingSeconds;

  readonly status =
    this.monitor.status;

  readonly isBusy = computed(() =>

    this.isActionPending() ||

    this.isTerminating()

  );


  // ========================================
  // REACTIVE MONITOR COORDINATION
  // ========================================

  private readonly monitorEffect =
    effect(() => {

      const running =
        this.runningState();

      const status =
        this.monitor.status();

      const reason =
        this.monitor.expirationReason();

      const busy =
        this.isBusy();

      untracked(() => {

        if (
          !running ||
          this.destroyed
        ) {

          return;

        }

        this.synchronizeMonitorState(

          status,

          reason,

          busy

        );

      });

    });


  // ========================================
  // START INACTIVITY COORDINATION
  // ========================================

  start(

    deadlines: AuthInactivityDeadlines,

    handlers: AuthInactivityCoordinatorHandlers

  ): void {

    if (
      !this.isBrowser ||
      this.destroyed
    ) {

      return;

    }

    this.stop();

    this.handlers = handlers;

    this.browserAvailable =
      this.isBrowserAvailable();

    this.automaticExpirationAttempted =
      false;

    try {

      this.reporter.start(
        handlers.reportActivity
      );

      this.activitySubscription =
        this.tracker.events$.subscribe(

          activity =>
            this.handleActivity(activity)

        );

      this.tracker.start();

      this.monitor.start(

        deadlines,

        handlers.validateDeadline

      );

      this.runningState.set(true);

      this.synchronizeMonitorState(

        this.monitor.status(),

        this.monitor.expirationReason(),

        false

      );

    } catch (error) {

      this.stop();

      throw error;

    }

  }


  // ========================================
  // UPDATE AUTHORITATIVE DEADLINES
  // ========================================

  updateDeadlines(
    deadlines: AuthInactivityDeadlines
  ): void {

    if (
      !this.isRunning() ||
      this.destroyed
    ) {

      return;

    }

    this.monitor.updateDeadlines(
      deadlines
    );

    this.synchronizeMonitorState(

      this.monitor.status(),

      this.monitor.expirationReason(),

      this.isBusy()

    );

  }


  // ========================================
  // BROWSER LIFECYCLE INTEGRATION
  // ========================================

  pauseBrowserActivity(): void {

    this.browserAvailable = false;

    this.pauseAutomaticActivity();

  }


  resumeBrowserActivity(): void {

    if (
      !this.isRunning() ||
      this.destroyed
    ) {

      return;

    }

    this.browserAvailable =
      this.isBrowserAvailable();

    if (!this.browserAvailable) {

      return;

    }

    this.monitor.recheck();

    this.synchronizeMonitorState(

      this.monitor.status(),

      this.monitor.expirationReason(),

      this.isBusy()

    );

  }


  // ========================================
  // HANDLE MEANINGFUL ACTIVITY
  // ========================================

  private handleActivity(
    activity: AuthActivityEvent
  ): void {

    if (

      !this.isRunning() ||

      this.destroyed ||

      !this.browserAvailable ||

      !this.isBrowserAvailable() ||

      this.isBusy() ||

      this.monitor.status() !== 'active' ||

      this.isDialogOpen() ||

      activity.source === 'session-warning'

    ) {

      return;

    }

    const deadline =
      this.monitor.effectiveExpiresAt();

    if (
      deadline === null ||
      Date.now() >= deadline
    ) {

      this.monitor.recheck();

      return;

    }

    this.reporter.acceptActivity(
      activity
    );

  }


  // ========================================
  // SYNCHRONIZE MONITOR STATE
  // ========================================

  private synchronizeMonitorState(

    status: AuthInactivityStatus,

    reason:
      AuthInactivityExpirationReason | null,

    busy: boolean

  ): void {

    if (
      !this.isRunning() ||
      this.destroyed
    ) {

      return;

    }

    switch (status) {

      case 'active':

        if (busy) {

          this.pauseAutomaticActivity();

          return;

        }

        this.closeWarningDialog();

        this.resumeAutomaticActivity();

        return;


      case 'warning':

      case 'validating':

      case 'unavailable':

        this.pauseAutomaticActivity();

        this.openWarningDialog();

        return;


      case 'extending':

        // Keep the tracker paused.
        // The reporter is temporarily enabled
        // by the explicit continuation action.

        this.tracker.pause();

        this.openWarningDialog();

        return;


      case 'expired':

        this.pauseAutomaticActivity();

        this.openWarningDialog();

        if (
          reason &&
          !busy &&
          !this.automaticExpirationAttempted
        ) {

          void this.handleConfirmedExpiration(
            reason
          );

        }

        return;


      case 'stopped':

        this.pauseAutomaticActivity();

        this.closeWarningDialog();

        return;

    }

  }


  // ========================================
  // PAUSE AUTOMATIC ACTIVITY
  // ========================================

  private pauseAutomaticActivity(): void {

    this.tracker.pause();

    this.reporter.pause();

  }


  // ========================================
  // RESUME AUTOMATIC ACTIVITY
  // ========================================

  private resumeAutomaticActivity(): void {

    if (

      !this.isRunning() ||

      !this.browserAvailable ||

      !this.isBrowserAvailable() ||

      this.isBusy() ||

      this.monitor.status() !== 'active' ||

      this.isDialogOpen()

    ) {

      return;

    }

    this.reporter.resume();

    this.tracker.resume();

  }


  // ========================================
  // OPEN SESSION WARNING DIALOG
  // ========================================

  private openWarningDialog(): void {

    if (

      !this.isRunning() ||

      this.destroyed ||

      this.dialogRef !== null ||

      this.document.visibilityState !==
        'visible'

    ) {

      return;

    }

    const generation =
      this.generation;

    const data: SessionExpirationDialogData = {

      onAction: action =>

        this.handleDialogAction(

          action,

          generation

        )

    };

    const ref = this.dialog.open(

      SessionExpirationDialog,

      {

        width: '460px',

        maxWidth: 'calc(100vw - 32px)',

        maxHeight: '90dvh',

        disableClose: true,

        hasBackdrop: true,

        autoFocus: 'dialog',

        restoreFocus: true,

        closeOnNavigation: false,

        role: 'alertdialog',

        ariaLabelledBy:
          'session-expiration-title',

        ariaDescribedBy:
          'session-expiration-description',

        data

      }

    );

    this.dialogRef = ref;

    this.dialogOpenState.set(true);

    this.dialogSubscription =
      ref.afterClosed().subscribe(() => {

        if (this.dialogRef !== ref) {

          return;

        }

        this.dialogRef = null;

        this.dialogSubscription = null;

        this.dialogOpenState.set(false);

        if (
          this.isCurrentGeneration(
            generation
          )
        ) {

          this.synchronizeMonitorState(

            this.monitor.status(),

            this.monitor.expirationReason(),

            this.isBusy()

          );

        }

      });

  }


  // ========================================
  // CLOSE SESSION WARNING DIALOG
  // ========================================

  private closeWarningDialog(): void {

    const ref = this.dialogRef;

    if (!ref) {

      return;

    }

    this.dialogSubscription?.unsubscribe();

    this.dialogSubscription = null;

    this.dialogRef = null;

    this.dialogOpenState.set(false);

    ref.close();

  }


  // ========================================
  // CENTRAL DIALOG ACTION HANDLER
  // ========================================

  private async handleDialogAction(

    action: SessionExpirationDialogAction,

    generation: number

  ): Promise<SessionExpirationDialogActionResult> {

    if (

      !this.isCurrentGeneration(
        generation
      ) ||

      !this.handlers ||

      this.isBusy()

    ) {

      return {

        success: false,

        message:
          'Another session operation is in progress.'

      };

    }

    this.actionPendingState.set(true);

    this.errorState.set('');

    try {

      switch (action) {

        case 'continue-session':

          return await this.continueSession(
            generation
          );


        case 'sign-out':

          return await this.terminateSession(

            'sign-out',

            generation

          );


        case 'sign-in-again':

          return await this.terminateSession(

            'sign-in-again',

            generation

          );


        case 'retry-validation':

          return this.retryValidation();

        default:
          return { success: false, message: 'Unsupported session dialog action.' };

      }

    } catch {

      return {

        success: false,

        message:
          'Unable to complete the session request. Please try again.'

      };

    } finally {

      if (
        this.isCurrentGeneration(
          generation
        )
      ) {

        this.actionPendingState.set(false);

        this.synchronizeMonitorState(

          this.monitor.status(),

          this.monitor.expirationReason(),

          this.isBusy()

        );

      }

    }

  }


  // ========================================
  // EXPLICIT CONTINUE SESSION
  // ========================================

  private async continueSession(

    generation: number

  ): Promise<SessionExpirationDialogActionResult> {

    if (

      !this.isBrowserAvailable() ||

      !this.browserAvailable

    ) {

      return {

        success: false,

        message:
          'Check your internet connection and try again.'

      };

    }

    if (!this.monitor.beginExtension()) {

      return {

        success: false,

        message:
          'This session cannot currently be extended.'

      };

    }

    this.tracker.pause();

    // Ordinary activity remains blocked.
    // Temporarily enable the reporter only
    // for this explicit continuation request.

    this.reporter.resume();

    const activity: AuthActivityEvent = {

      source: 'session-warning',

      type: 'continue-session',

      timestamp: Date.now()

    };

    try {

      const result =
        await this.reporter.reportImmediately(
          activity
        );

      if (
        !this.isCurrentGeneration(
          generation
        )
      ) {

        return {

          success: false,

          message:
            'The authentication session has changed.'

        };

      }

      switch (result.outcome) {

        case 'reported':

          return this.applyContinuationResult(

            result.idleExpiresAt

          );


        case 'session-expired':

          // Request authoritative validation
          // rather than guessing the reason.

          this.monitor.cancelExtension();

          this.monitor.recheck();

          return {

            success: false,

            message:
              'Your session is no longer valid. Session status is being checked.'

          };


        case 'temporarily-unavailable':

          return {

            success: false,

            message:
              'Unable to extend your session. Please check your connection and try again.'

          };


        case 'cancelled':

          return {

            success: false,

            message:
              'The session extension was cancelled.'

          };

        default:
          return {
            success: false,
            message: 'The server returned an unexpected session extension result.'
          };
      }

    } finally {

      if (
        this.isCurrentGeneration(
          generation
        )
      ) {

        this.reporter.pause();

        this.monitor.cancelExtension();

      }

    }

  }


  // ========================================
  // APPLY CONTINUATION RESPONSE
  // ========================================

  private applyContinuationResult(

    idleExpiresAt: number

  ): SessionExpirationDialogActionResult {

    const state =
      this.monitor.state();

    const expiresAt =
      state.expiresAt;

    if (

      expiresAt === null ||

      !Number.isSafeInteger(
        idleExpiresAt
      ) ||

      idleExpiresAt <= 0 ||

      idleExpiresAt > expiresAt

    ) {

      return {

        success: false,

        message:
          'The server returned invalid session information.'

      };

    }

    // Preserve a newer authoritative idle
    // deadline if another tab updated it
    // while this request was executing.

    const latestIdleExpiresAt =
      Math.max(

        state.idleExpiresAt ?? 0,

        idleExpiresAt

      );

    const deadlines: AuthInactivityDeadlines = {

      idleExpiresAt:
        latestIdleExpiresAt,

      expiresAt

    };

    this.monitor.completeExtension(
      deadlines
    );

    if (expiresAt <= Date.now()) {

      return {

        success: false,

        message:
          'Your maximum session duration has been reached.'

      };

    }

    if (
      latestIdleExpiresAt <= Date.now()
    ) {

      return {

        success: false,

        message:
          'The session could not be extended.'

      };

    }

    return {

      success: true

    };

  }


  // ========================================
  // RETRY SESSION VALIDATION
  // ========================================

  private retryValidation():
    SessionExpirationDialogActionResult {

    if (!this.isBrowserAvailable()) {

      return {

        success: false,

        message:
          'No network connection is currently available.'

      };

    }

    this.monitor.recheck();

    // Success means the retry was initiated,
    // not that the session has been validated.

    return {

      success: true

    };

  }


  // ========================================
  // MANUAL SESSION TERMINATION
  // ========================================

  private async terminateSession(

    action:
      'sign-out' | 'sign-in-again',

    generation: number

  ): Promise<SessionExpirationDialogActionResult> {

    const handlers =
      this.handlers;

    if (
      !handlers ||
      !this.isCurrentGeneration(
        generation
      )
    ) {

      return {

        success: false

      };

    }

    this.terminatingState.set(true);

    this.pauseAutomaticActivity();

    try {

      if (action === 'sign-out') {

        await handlers.signOut();

      } else {

        await handlers.signInAgain();

      }

      if (
        this.isCurrentGeneration(
          generation
        )
      ) {

        this.stop();

      }

      return {

        success: true

      };

    } catch {

      return {

        success: false,

        message:
          'Unable to end your session. Please try again.'

      };

    } finally {

      if (
        this.isCurrentGeneration(
          generation
        )
      ) {

        this.terminatingState.set(false);

      }

    }

  }


  // ========================================
  // AUTOMATIC CONFIRMED EXPIRATION
  // ========================================

  private async handleConfirmedExpiration(

    reason: AuthInactivityExpirationReason

  ): Promise<void> {

    const handlers =
      this.handlers;

    if (

      !handlers ||

      !this.isRunning() ||

      this.isBusy() ||

      this.automaticExpirationAttempted

    ) {

      return;

    }

    const generation =
      this.generation;

    this.automaticExpirationAttempted =
      true;

    this.terminatingState.set(true);

    this.pauseAutomaticActivity();

    try {

      await handlers.expireSession(
        reason
      );

      if (
        this.isCurrentGeneration(
          generation
        )
      ) {

        this.stop();

      }

    } catch {

      if (
        this.isCurrentGeneration(
          generation
        )
      ) {

        this.errorState.set(

          'Your session has expired. Please sign in again.'

        );

        // Do not repeatedly attempt automatic
        // termination. Keep the expired dialog
        // available for manual sign-in.

        this.openWarningDialog();

      }

    } finally {

      if (
        this.isCurrentGeneration(
          generation
        )
      ) {

        this.terminatingState.set(false);

      }

    }

  }


  // ========================================
  // SESSION GENERATION PROTECTION
  // ========================================

  private isCurrentGeneration(

    generation: number

  ): boolean {

    return (

      !this.destroyed &&

      this.isRunning() &&

      generation === this.generation

    );

  }


  // ========================================
  // BROWSER AVAILABILITY
  // ========================================

  private isBrowserAvailable(): boolean {

    return (

      this.isBrowser &&

      this.document.visibilityState ===
        'visible' &&

      typeof navigator !== 'undefined' &&

      navigator.onLine !== false

    );

  }


  // ========================================
  // STOP INACTIVITY COORDINATION
  // ========================================

  stop(): void {

    this.generation++;

    this.runningState.set(false);

    this.handlers = null;

    this.browserAvailable = false;

    this.activitySubscription?.unsubscribe();

    this.activitySubscription = null;

    this.tracker.stop();

    this.reporter.stop();

    this.monitor.stop();

    this.closeWarningDialog();

    this.actionPendingState.set(false);

    this.terminatingState.set(false);

    this.errorState.set('');

    this.automaticExpirationAttempted =
      false;

  }


  // ========================================
  // SERVICE CLEANUP
  // ========================================

  ngOnDestroy(): void {

    if (this.destroyed) {

      return;

    }

    this.destroyed = true;

    this.monitorEffect.destroy();

    this.stop();

  }

}