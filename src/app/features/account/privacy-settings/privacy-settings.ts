import { Component, OnInit, inject, signal, effect } from '@angular/core';

import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

import {
  AccountSettingsService,
  PrivacyPreferences,
  AccountDeletionStatus,
} from '../../../core/services/account-settings';

@Component({
  selector: 'app-privacy-settings',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './privacy-settings.html',
  styleUrl: './privacy-settings.scss',
})
export class PrivacySettingsComponent implements OnInit {
  private readonly service = inject(AccountSettingsService);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly exporting = signal(false);
  readonly deletionBusy = signal(false);
  readonly error = signal('');
  readonly success = signal('');
  readonly confirmDeletion = signal(false);

  private readonly successPopupEffect = effect((onCleanup) => {
    if (!this.success()) {
      return;
    }

    const timeout = setTimeout(() => {
      this.success.set('');
    }, 2500);

    onCleanup(() => {
      clearTimeout(timeout);
    });
  });

  preferences: PrivacyPreferences | null = null;

  deletionStatus = signal<AccountDeletionStatus>({
    status: 'NONE',
    requestedAt: null,
  });

  readonly retentionOptions: {
    value: PrivacyPreferences['retentionDays'];
    label: string;
  }[] = [
    { value: 30, label: '30 days' },
    { value: 90, label: '90 days' },
    { value: 365, label: '1 year' },
    { value: 1825, label: '5 years' },
  ];

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');

    try {
      const [preferences, deletion] = await Promise.all([
        firstValueFrom(this.service.getPrivacyPreferences()),
        firstValueFrom(this.service.getDeletionStatus()),
      ]);

      this.preferences = preferences;
      this.deletionStatus.set(deletion);
    } catch {
      this.error.set('Unable to load privacy settings.');
    } finally {
      this.loading.set(false);
    }
  }

  async save(): Promise<void> {
    if (!this.preferences || this.saving()) return;

    this.saving.set(true);
    this.error.set('');
    this.success.set('');

    try {
      this.preferences = await firstValueFrom(
        this.service.savePrivacyPreferences({
          ...this.preferences,
        }),
      );

      this.success.set('Privacy preferences saved.');
    } catch {
      this.error.set('Unable to save privacy preferences.');
    } finally {
      this.saving.set(false);
    }
  }

  async exportData(): Promise<void> {
    if (this.exporting()) return;

    this.exporting.set(true);
    this.error.set('');
    this.success.set('');

    try {
      const data = await firstValueFrom(this.service.exportAccountData());

      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');

      link.href = url;
      link.download = 'tutor-ai-account-data.json';
      document.body.appendChild(link);
      link.click();
      link.remove();

      URL.revokeObjectURL(url);

      this.success.set('Account data export created.');
    } catch {
      this.error.set('Unable to export account data.');
    } finally {
      this.exporting.set(false);
    }
  }

  openDeletionConfirmation(): void {
    this.confirmDeletion.set(true);
    this.error.set('');
  }

  closeDeletionConfirmation(): void {
    this.confirmDeletion.set(false);
  }

  async requestDeletion(): Promise<void> {
    if (this.deletionBusy()) return;

    this.deletionBusy.set(true);
    this.error.set('');
    this.success.set('');

    try {
      const result = await firstValueFrom(this.service.requestAccountDeletion());

      this.deletionStatus.set(result);
      this.confirmDeletion.set(false);

      this.success.set('Deletion request recorded. Your account has not been deleted.');
    } catch {
      this.error.set('Unable to submit deletion request.');
    } finally {
      this.deletionBusy.set(false);
    }
  }

  async cancelDeletion(): Promise<void> {
    if (this.deletionBusy()) return;

    this.deletionBusy.set(true);
    this.error.set('');
    this.success.set('');

    try {
      const result = await firstValueFrom(this.service.cancelAccountDeletion());

      this.deletionStatus.set(result);
      this.success.set('Deletion request cancelled.');
    } catch {
      this.error.set('Unable to cancel deletion request.');
    } finally {
      this.deletionBusy.set(false);
    }
  }
}
