import { Component, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AuthInactivityMonitor } from '../../../core/services/auth-inactivity-monitor';
import { AUTH_INACTIVITY_CONFIG } from '../../../core/models/auth-inactivity.models';

export type SessionExpirationDialogAction =
  'continue-session' | 'sign-out' | 'sign-in-again' | 'retry-validation';

export interface SessionExpirationDialogActionResult {
  readonly success: boolean;

  readonly message?: string;
}

export interface SessionExpirationDialogData {
  readonly onAction: (
    action: SessionExpirationDialogAction,
  ) => Promise<SessionExpirationDialogActionResult>;
}

@Component({
  selector: 'app-session-expiration-dialog',
  standalone: true,
  imports: [MatDialogModule, MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  templateUrl: './session-expiration-dialog.html',
  styleUrl: './session-expiration-dialog.scss',
})
export class SessionExpirationDialog {
  private readonly monitor = inject(AuthInactivityMonitor);
  private readonly dialogRef = inject(MatDialogRef<SessionExpirationDialog>);
  private readonly data: SessionExpirationDialogData = inject(MAT_DIALOG_DATA);
  private readonly config = AUTH_INACTIVITY_CONFIG;
  readonly state = this.monitor.state;
  readonly status = this.monitor.status;
  readonly warning = this.monitor.warning;
  readonly remainingSeconds = this.monitor.remainingSeconds;
  readonly canExtendSession = this.monitor.canExtendSession;
  private readonly pendingActionState = signal<SessionExpirationDialogAction | null>(null);
  readonly pendingAction = this.pendingActionState.asReadonly();
  readonly errorMessage = signal('');
  readonly isAbsoluteDeadline = computed(() => this.warning()?.deadlineType === 'absolute');
  readonly isExtending = computed(() => this.status() === 'extending');
  readonly isValidating = computed(() => this.status() === 'validating');
  readonly isUnavailable = computed(() => this.status() === 'unavailable');
  readonly isExpired = computed(() => this.status() === 'expired');
  readonly isBusy = computed(
    () => this.pendingAction() !== null || this.isExtending() || this.isValidating(),
  );

  readonly countdown = computed(() => {
    const seconds = Math.max(
      0,

      this.remainingSeconds(),
    );

    const minutes = Math.floor(seconds / 60);

    const remaining = seconds % 60;

    return String(minutes).padStart(2, '0') + ':' + String(remaining).padStart(2, '0');
  });

  readonly progressPercentage = computed(() => {
    const remainingMs = this.state().remainingMs ?? 0;

    const percentage = (remainingMs / this.config.warningBeforeExpiryMs) * 100;

    return Math.max(
      0,

      Math.min(100, percentage),
    );
  });

  readonly dialogIcon = computed(() => {
    if (this.isUnavailable()) {
      return 'wifi_off';
    }

    if (this.isExpired()) {
      return 'lock_clock';
    }

    if (this.isValidating()) {
      return 'verified_user';
    }

    return 'schedule';
  });

  readonly dialogTitle = computed(() => {
    if (this.isExpired()) {
      return 'Your session has expired';
    }

    if (this.isUnavailable()) {
      return 'Unable to verify your session';
    }

    if (this.isValidating()) {
      return 'Verifying your session';
    }

    if (this.isExtending()) {
      return 'Extending your session';
    }

    return 'Your session is about to expire';
  });

  readonly dialogDescription = computed(() => {
    if (this.isExpired()) {
      return 'Your session has ended. ' + 'Please sign in again to continue learning.';
    }

    if (this.isUnavailable()) {
      return 'We could not verify your session. ' + 'Check your internet connection and try again.';
    }

    if (this.isValidating()) {
      return 'We are checking your session securely. ' + 'Please wait.';
    }

    if (this.isExtending()) {
      return 'We are requesting a session extension. ' + 'Please wait.';
    }

    if (this.isAbsoluteDeadline()) {
      return (
        'Your maximum session duration is nearly reached. ' +
        'You will need to sign in again to continue learning.'
      );
    }

    return (
      'For your security, your session will expire ' +
      'soon due to inactivity. Continue your session ' +
      'to keep learning with Ish.'
    );
  });

  readonly primaryAction = computed<SessionExpirationDialogAction>(() => {
    if (this.isExpired()) {
      return 'sign-in-again';
    }

    if (this.isUnavailable()) {
      return 'retry-validation';
    }

    if (this.isAbsoluteDeadline()) {
      return 'sign-in-again';
    }

    return 'continue-session';
  });

  readonly primaryButtonLabel = computed(() => {
    switch (this.primaryAction()) {
      case 'sign-in-again':
        return 'Sign in again';

      case 'retry-validation':
        return 'Retry connection';

      default:
        return 'Continue session';
    }
  });

  readonly primaryDisabled = computed(() => {
    if (this.isBusy()) {
      return true;
    }

    if (this.primaryAction() === 'continue-session') {
      return !this.canExtendSession();
    }

    return false;
  });

  constructor() {
    this.dialogRef.disableClose = true;
  }

  async onPrimaryAction(): Promise<void> {
    if (this.primaryDisabled()) {
      return;
    }

    await this.executeAction(this.primaryAction());
  }

  async onSignOut(): Promise<void> {
    if (this.isBusy()) {
      return;
    }

    await this.executeAction('sign-out');
  }

  private async executeAction(action: SessionExpirationDialogAction): Promise<void> {
    if (this.pendingAction() !== null) {
      return;
    }

    this.errorMessage.set('');

    this.pendingActionState.set(action);

    try {
      const result = await this.data.onAction(action);

      if (!result.success) {
        this.errorMessage.set(
          result.message ?? 'Unable to complete your request. Please try again.',
        );
      }
    } catch {
      this.errorMessage.set('Something went wrong. Please try again.');
    } finally {
      this.pendingActionState.set(null);
    }
  }
}
