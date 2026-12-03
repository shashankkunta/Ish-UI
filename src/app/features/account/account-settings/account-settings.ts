import {
  Component,
  OnInit,
  computed,
  inject,
  signal,
  AfterViewChecked,
  effect,
} from '@angular/core';
import {
  AccountSecurityService,
  AccountSecurityResponse,
} from '../../../core/services/account-security';
import { TemplateRef, ViewChild } from '@angular/core';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { LearningPreferencesComponent } from '../learning-preferences/learning-preferences';
import { AiPreferencesComponent } from '../ai-preferences/ai-preferences';
import { NotificationSettingsComponent } from '../notification-settings/notification-settings';
import { PrivacySettingsComponent } from '../privacy-settings/privacy-settings';
import {
  ConnectedAccountsService,
  ConnectedAccountsResponse,
} from '../../../core/services/connected-accounts';
import { environment } from '../../../../environments/environment';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';

import { Auth, UserProfile } from '../../../core/services/auth';

type AccountSection =
  'profile' | 'learning' | 'ai' | 'notifications' | 'security' | 'connected' | 'privacy';

@Component({
  selector: 'app-account-settings',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LearningPreferencesComponent,
    AiPreferencesComponent,
    NotificationSettingsComponent,
    PrivacySettingsComponent,
    MatTooltipModule,
    MatIconModule,
    MatDialogModule,
  ],
  templateUrl: './account-settings.html',
  styleUrl: './account-settings.scss',
})
export class AccountSettings implements OnInit, AfterViewChecked {
  readonly auth = inject(Auth);

  readonly profile = signal<UserProfile | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);

  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  private readonly successPopupEffect = effect((onCleanup) => {
    if (!this.successMessage()) {
      return;
    }

    const timeout = setTimeout(() => {
      this.successMessage.set('');
    }, 2500);

    onCleanup(() => {
      clearTimeout(timeout);
    });
  });

  readonly activeSection = signal<AccountSection>('profile');

  fullName = '';

  readonly sections: {
    id: AccountSection;
    label: string;
    description: string;
    icon: string;
  }[] = [
    {
      id: 'profile',
      label: 'My Profile',
      description: 'Personal and account information',
      icon: 'person',
    },
    {
      id: 'learning',
      label: 'Learning Data',
      description: 'Courses, progress and history',
      icon: 'school',
    },
    {
      id: 'ai',
      label: 'AI Preferences',
      description: 'Personalize your AI tutor',
      icon: 'psychology',
    },
    {
      id: 'notifications',
      label: 'Notifications',
      description: 'Learning reminders and alerts',
      icon: 'notifications',
    },
    {
      id: 'security',
      label: 'Security',
      description: 'Password and account protection',
      icon: 'shield',
    },
    {
      id: 'connected',
      label: 'Connected Accounts',
      description: 'Google and other login methods',
      icon: 'link',
    },
    {
      id: 'privacy',
      label: 'Privacy',
      description: 'Account data and privacy',
      icon: 'lock',
    },
  ];

  readonly initials = computed(() => {
    const name = this.profile()?.fullName ?? this.auth.currentUser()?.fullName ?? '';

    return (
      name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase())
        .join('') || 'U'
    );
  });

  readonly hasChanges = computed(() => {
    const current = this.profile();

    if (!current) {
      return false;
    }

    return this.fullName.trim() !== current.fullName;
  });

  async ngOnInit(): Promise<void> {
    await this.loadProfile();
  }

  async loadProfile(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set('');

    try {
      const result = await firstValueFrom(this.auth.getProfile());

      this.profile.set(result);
      this.fullName = result.fullName;
    } catch {
      this.errorMessage.set('Unable to load your account information. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }

  selectSection(section: AccountSection): void {
    this.activeSection.set(section);
    this.errorMessage.set('');
    this.successMessage.set('');

    if (section === 'connected') {
      void this.loadConnections();
    }

    if (section === 'security') {
      void this.loadSecurity();
    }
  }

  async saveProfile(): Promise<void> {
    this.errorMessage.set('');
    this.successMessage.set('');

    const name = this.fullName.trim();

    if (!name) {
      this.errorMessage.set('Full name is required.');
      return;
    }

    if (name.length > 150) {
      this.errorMessage.set('Full name cannot exceed 150 characters.');
      return;
    }

    if (name === this.profile()?.fullName) {
      return;
    }

    this.saving.set(true);

    try {
      const updated = await firstValueFrom(this.auth.updateProfile(name));

      this.profile.set(updated);
      this.fullName = updated.fullName;

      this.successMessage.set('Your profile has been updated successfully.');
    } catch (error: unknown) {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        this.errorMessage.set('Your session has expired. Please sign in again.');
      } else {
        this.errorMessage.set('Unable to save your profile. Please try again.');
      }
    } finally {
      this.saving.set(false);
    }
  }

  resetChanges(): void {
    this.fullName = this.profile()?.fullName ?? '';
    this.errorMessage.set('');
    this.successMessage.set('');
  }

  private readonly connectedAccountsService = inject(ConnectedAccountsService);
  private readonly dialog = inject(MatDialog);

  @ViewChild('disconnectGoogleDialog')
  private disconnectGoogleDialog!: TemplateRef<unknown>;

  readonly connections = signal<ConnectedAccountsResponse | null>(null);

  readonly connectionsLoading = signal(false);
  readonly connectionSaving = signal(false);
  readonly connectionPassword = signal('');

  readonly connectionError = signal('');
  readonly connectionSuccess = signal('');

  private googleButtonElement: HTMLElement | null = null;

  async loadConnections(): Promise<void> {
    this.connectionsLoading.set(true);
    this.connectionError.set('');

    try {
      const result = await firstValueFrom(this.connectedAccountsService.getConnections());

      this.connections.set(result);
    } catch {
      this.connectionError.set('Unable to load connected accounts.');
    } finally {
      this.connectionsLoading.set(false);
    }
  }

  initializeGoogleButton(element: HTMLElement): void {
    if (this.googleButtonElement === element) {
      return;
    }

    const google = (
      window as Window & {
        google?: {
          accounts: {
            id: {
              initialize: (options: {
                client_id: string;
                callback: (response: { credential: string }) => void;
              }) => void;
              renderButton: (
                element: HTMLElement,
                options: {
                  theme: string;
                  size: string;
                  text: string;
                },
              ) => void;
            };
          };
        };
      }
    ).google;

    if (!google) {
      this.connectionError.set('Google Sign-In is unavailable. Please refresh the page.');
      return;
    }

    google.accounts.id.initialize({
      client_id: environment.googleClientId,
      callback: (response) => {
        void this.connectGoogle(response.credential);
      },
    });

    element.replaceChildren();

    google.accounts.id.renderButton(element, {
      theme: 'outline',
      size: 'large',
      text: 'continue_with',
    });

    this.googleButtonElement = element;
  }

  async connectGoogle(credential: string): Promise<void> {
    if (this.connectionSaving()) {
      return;
    }

    const currentPassword = this.connectionPassword();
    if (!currentPassword) {
      this.connectionError.set('Enter your current password first.');
      return;
    }
    this.connectionPassword.set('');
    this.connectionSaving.set(true);
    this.connectionError.set('');
    this.connectionSuccess.set('');

    try {
      const result = await firstValueFrom(
        this.connectedAccountsService.connectGoogle(credential, currentPassword),
      );

      this.connections.set(result);
      this.connectionSuccess.set('Google account connected. Sign in again to continue.');
    } catch (error: unknown) {
      if (error instanceof HttpErrorResponse && error.status === 409) {
        this.connectionError.set(
          'This Google account cannot be connected. ' +
            'Check that the email matches and the Google ' +
            'account is not already linked elsewhere.',
        );
      } else {
        this.connectionError.set(
          error instanceof HttpErrorResponse && error.status === 429
            ? 'Too many verification attempts. Try again later.'
            : 'Unable to connect Google account. Check your current password.',
        );
      }
    } finally {
      this.connectionSaving.set(false);
    }
  }

  async disconnectGoogle(): Promise<void> {
    if (
      this.connectionSaving() ||
      !this.connections()?.googleConnected ||
      !this.connections()?.passwordConnected
    ) {
      return;
    }

    this.connectionError.set('');
    this.connectionSuccess.set('');

    if (!this.connectionPassword()) {
      this.connectionError.set('Enter your current password first.');
      return;
    }

    if (this.dialog.getDialogById('disconnect-google-dialog')) {
      return;
    }

    const dialogRef = this.dialog.open(this.disconnectGoogleDialog, {
      id: 'disconnect-google-dialog',
      width: '440px',
      maxWidth: 'calc(100vw - 32px)',
      hasBackdrop: true,
      backdropClass: 'account-dialog-backdrop',
      panelClass: 'account-confirm-dialog',
      autoFocus: 'first-tabbable',
      restoreFocus: true,
      disableClose: false,
      ariaLabelledBy: 'disconnect-dialog-title',
      ariaDescribedBy: 'disconnect-dialog-description',
    });

    const confirmed = await firstValueFrom(dialogRef.afterClosed());

    if (confirmed !== true) {
      return;
    }

    if (
      this.connectionSaving() ||
      !this.connections()?.googleConnected ||
      !this.connections()?.passwordConnected
    ) {
      return;
    }

    const currentPassword = this.connectionPassword();

    if (!currentPassword) {
      this.connectionError.set('Enter your current password first.');
      return;
    }

    this.connectionPassword.set('');
    this.connectionSaving.set(true);
    this.connectionError.set('');
    this.connectionSuccess.set('');

    try {
      const result = await firstValueFrom(
        this.connectedAccountsService.disconnectGoogle(currentPassword),
      );

      this.connections.set(result);
      this.googleButtonElement = null;

      this.connectionSuccess.set('Google account disconnected. Sign in again to continue.');
    } catch (error: unknown) {
      if (error instanceof HttpErrorResponse && error.status === 409) {
        this.connectionError.set('You must set a password before disconnecting Google.');
      } else {
        this.connectionError.set(
          error instanceof HttpErrorResponse && error.status === 429
            ? 'Too many verification attempts. Try again later.'
            : 'Unable to disconnect Google account. Check your current password.',
        );
      }
    } finally {
      this.connectionSaving.set(false);
    }
  }

  ngAfterViewChecked(): void {
    if (
      this.activeSection() !== 'connected' ||
      !this.connections() ||
      this.connections()?.googleConnected
    ) {
      this.googleButtonElement = null;
      return;
    }

    const container = document.getElementById('connect-google-button');

    if (container) {
      this.initializeGoogleButton(container);
    }
  }

  private readonly accountSecurityService = inject(AccountSecurityService);

  readonly securityDetails = signal<AccountSecurityResponse | null>(null);

  readonly securityLoading = signal(false);
  readonly securitySaving = signal(false);
  readonly securityError = signal('');
  readonly securitySuccess = signal('');

  currentPassword = '';
  newPassword = '';
  confirmPassword = '';

  async loadSecurity(): Promise<void> {
    this.securityLoading.set(true);
    this.securityError.set('');
    this.securitySuccess.set('');

    try {
      const response = await firstValueFrom(this.accountSecurityService.getSecurity());

      this.securityDetails.set(response);
    } catch {
      this.securityError.set('Unable to load your security settings.');
    } finally {
      this.securityLoading.set(false);
    }
  }

  async changePassword(): Promise<void> {
    if (this.securitySaving()) {
      return;
    }

    this.securityError.set('');
    this.securitySuccess.set('');

    if (!this.currentPassword || this.newPassword.length < 12 || this.newPassword.length > 128) {
      this.securityError.set(
        'Enter your current password and a new password ' + 'containing 12 to 128 characters.',
      );
      return;
    }

    if (this.newPassword !== this.confirmPassword) {
      this.securityError.set('The new passwords do not match.');
      return;
    }

    this.securitySaving.set(true);

    try {
      const result = await firstValueFrom(
        this.accountSecurityService.changePassword(this.currentPassword, this.newPassword),
      );

      this.securityDetails.set(result);

      this.connections.update((existing) =>
        existing
          ? {
              ...existing,
              passwordConnected: result.passwordConfigured,
            }
          : existing,
      );
      this.currentPassword = '';
      this.newPassword = '';
      this.confirmPassword = '';

      this.securitySuccess.set('Your password was updated successfully.');
    } catch (error: unknown) {
      this.securityError.set(
        error instanceof HttpErrorResponse && error.status === 400
          ? 'Your current password may be incorrect, ' + 'or the new password is invalid.'
          : 'Unable to update your password.',
      );
    } finally {
      this.securitySaving.set(false);
    }
  }

  readonly googleVerificationLoading = signal(false);
  readonly googlePasswordVerified = signal(false);

  private verificationProof = '';
  private verificationPopup: Window | null = null;

  private readonly backendOrigin = 'http://localhost:8080';

  async verifyGoogleForPassword(): Promise<void> {
    if (this.googleVerificationLoading()) {
      return;
    }

    this.securityError.set('');
    this.securitySuccess.set('');
    this.googleVerificationLoading.set(true);

    // Open immediately from the click event to avoid
    // browser popup blockers after the API request.
    const popup = window.open(
      'about:blank',
      'tutor-ai-security-verification',
      'width=520,height=680',
    );

    if (!popup) {
      this.googleVerificationLoading.set(false);
      this.securityError.set('Please allow popups to verify your Google account.');
      return;
    }

    this.verificationPopup = popup;

    const onMessage = (event: MessageEvent) => {
      if (
        event.origin !== this.backendOrigin ||
        event.source !== popup ||
        event.data?.type !== 'TUTOR_AI_GOOGLE_VERIFICATION'
      ) {
        return;
      }

      window.removeEventListener('message', onMessage);
      this.googleVerificationLoading.set(false);
      this.verificationPopup = null;

      if (
        event.data.success === true &&
        typeof event.data.proof === 'string' &&
        /^[A-Za-z0-9_-]{43}$/.test(event.data.proof)
      ) {
        this.verificationProof = event.data.proof;
        this.googlePasswordVerified.set(true);

        this.securitySuccess.set(
          'Google verification successful. ' + 'You can now create your password.',
        );
      } else {
        this.securityError.set('Google verification failed or was cancelled.');
      }
    };

    window.addEventListener('message', onMessage);

    try {
      const response = await firstValueFrom(this.accountSecurityService.startGoogleVerification());

      if (popup.closed) {
        throw new Error('Verification popup was closed');
      }

      const authorizationUrl = new URL(response.authorizationUrl);

      if (
        authorizationUrl.protocol !== 'https:' ||
        authorizationUrl.hostname !== 'accounts.google.com'
      ) {
        throw new Error('Unexpected Google authorization URL');
      }

      popup.location.href = authorizationUrl.toString();
    } catch {
      window.removeEventListener('message', onMessage);
      popup.close();

      this.verificationPopup = null;
      this.googleVerificationLoading.set(false);

      this.securityError.set('Unable to start Google verification.');
    }
  }

  async setGooglePassword(): Promise<void> {
    if (this.securitySaving()) {
      return;
    }

    this.securityError.set('');
    this.securitySuccess.set('');

    if (!this.googlePasswordVerified() || !this.verificationProof) {
      this.securityError.set('Verify your Google account first.');
      return;
    }

    if (this.newPassword.length < 12 || this.newPassword.length > 128 || !this.newPassword.trim()) {
      this.securityError.set('Password must contain 12 to 128 characters.');
      return;
    }

    if (this.newPassword !== this.confirmPassword) {
      this.securityError.set('The passwords do not match.');
      return;
    }

    this.securitySaving.set(true);

    try {
      const result = await firstValueFrom(
        this.accountSecurityService.setPassword(this.verificationProof, this.newPassword),
      );

      this.securityDetails.set(result);

      this.connections.update((existing) =>
        existing
          ? {
              ...existing,
              passwordConnected: true,
            }
          : existing,
      );

      this.verificationProof = '';
      this.googlePasswordVerified.set(false);
      this.newPassword = '';
      this.confirmPassword = '';

      this.securitySuccess.set(
        'Password created successfully. ' + 'You can now sign in with email and password.',
      );
    } catch {
      this.securityError.set(
        'Unable to create your password. ' +
          'Your verification may have expired. ' +
          'Please verify with Google again.',
      );

      this.verificationProof = '';
      this.googlePasswordVerified.set(false);
    } finally {
      this.securitySaving.set(false);
    }
  }
}
