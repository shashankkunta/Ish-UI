
import {
  Component,
  OnInit,
  inject,
  signal
} from '@angular/core';

import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

import {
  AccountSettingsService,
  NotificationPreferences
} from '../../../core/services/account-settings';

@Component({
  selector: 'app-notification-settings',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './notification-settings.html',
  styleUrl: './notification-settings.scss'
})
export class NotificationSettingsComponent implements OnInit {

  private readonly service = inject(AccountSettingsService);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly success = signal('');

  preferences: NotificationPreferences | null = null;

  readonly days = [
    { value: 1, label: 'Mon' },
    { value: 2, label: 'Tue' },
    { value: 3, label: 'Wed' },
    { value: 4, label: 'Thu' },
    { value: 5, label: 'Fri' },
    { value: 6, label: 'Sat' },
    { value: 7, label: 'Sun' }
  ];

  readonly timeZones = [
    { value: 'UTC', label: 'UTC' },
    { value: 'America/New_York', label: 'Eastern Time' },
    { value: 'America/Chicago', label: 'Central Time' },
    { value: 'America/Denver', label: 'Mountain Time' },
    { value: 'America/Los_Angeles', label: 'Pacific Time' },
    { value: 'Asia/Kolkata', label: 'India Standard Time' },
    { value: 'Europe/London', label: 'United Kingdom' }
  ];

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    this.success.set('');

    try {
      this.preferences = await firstValueFrom(
        this.service.getNotificationPreferences()
      );
    } catch {
      this.error.set('Unable to load notification preferences.');
    } finally {
      this.loading.set(false);
    }
  }

  hasDay(day: number): boolean {
    return this.preferences?.reminderDays
      .split(',')
      .includes(String(day)) ?? false;
  }

  toggleDay(day: number): void {
    if (!this.preferences) return;

    const selected = this.preferences.reminderDays
      .split(',')
      .map(Number);

    let updated: number[];

    if (selected.includes(day)) {
      if (selected.length === 1) return;
      updated = selected.filter(value => value !== day);
    } else {
      updated = [...selected, day];
    }

    this.preferences.reminderDays = updated
      .sort((a, b) => a - b)
      .join(',');

    this.success.set('');
  }

  async save(): Promise<void> {
    if (!this.preferences || this.saving()) return;

    this.error.set('');
    this.success.set('');
    this.saving.set(true);

    try {
      this.preferences = await firstValueFrom(
        this.service.saveNotificationPreferences({
          ...this.preferences
        })
      );

      this.success.set('Notification preferences saved.');
    } catch {
      this.error.set('Unable to save notification preferences.');
    } finally {
      this.saving.set(false);
    }
  }
}
