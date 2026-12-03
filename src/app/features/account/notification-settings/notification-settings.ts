import { Component, OnInit, computed, inject, signal, effect } from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatTimepickerModule } from '@angular/material/timepicker';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSelectModule } from '@angular/material/select';
import { Auth } from '../../../core/services/auth';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

import {
  AccountSettingsService,
  NotificationPreferences,
} from '../../../core/services/account-settings';

@Component({
  selector: 'app-notification-settings',
  standalone: true,
  imports: [
    FormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatTimepickerModule,
    MatSlideToggleModule,
    MatSelectModule,
  ],
  templateUrl: './notification-settings.html',
  styleUrl: './notification-settings.scss',
})
export class NotificationSettingsComponent implements OnInit {
  private readonly service = inject(AccountSettingsService);

  private readonly auth = inject(Auth);
  readonly accountEmail = computed(() => this.auth.currentUser()?.email ?? '');

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly success = signal('');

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

  preferences: NotificationPreferences | null = null;
  reminderTimeValue: Date | null = null;

  readonly days = [
    { value: 1, label: 'Mon' },
    { value: 2, label: 'Tue' },
    { value: 3, label: 'Wed' },
    { value: 4, label: 'Thu' },
    { value: 5, label: 'Fri' },
    { value: 6, label: 'Sat' },
    { value: 7, label: 'Sun' },
  ];

  readonly timeZones = [
    { value: 'UTC', label: 'UTC' },
    { value: 'America/New_York', label: 'Eastern Time' },
    { value: 'America/Chicago', label: 'Central Time' },
    { value: 'America/Denver', label: 'Mountain Time' },
    { value: 'America/Los_Angeles', label: 'Pacific Time' },
    { value: 'Asia/Kolkata', label: 'India Standard Time' },
    { value: 'Europe/London', label: 'United Kingdom' },
  ];

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    this.success.set('');

    try {
      this.preferences = await firstValueFrom(this.service.getNotificationPreferences());

      this.initializeReminderTime();
    } catch {
      this.error.set('Unable to load notification preferences.');
    } finally {
      this.loading.set(false);
    }
  }

  hasDay(day: number): boolean {
    return this.preferences?.reminderDays.split(',').includes(String(day)) ?? false;
  }

  private initializeReminderTime(): void {
    this.reminderTimeValue = null;

    if (!this.preferences?.reminderTime) {
      return;
    }

    const [hours, minutes] = this.preferences.reminderTime.split(':').map(Number);

    if (
      !Number.isInteger(hours) ||
      !Number.isInteger(minutes) ||
      hours < 0 ||
      hours > 23 ||
      minutes < 0 ||
      minutes > 59
    ) {
      return;
    }

    const date = new Date();

    date.setHours(hours, minutes, 0, 0);

    this.reminderTimeValue = date;
  }

  onReminderTimeChange(value: Date | null): void {
    this.reminderTimeValue = value;

    if (!this.preferences) {
      return;
    }

    this.success.set('');

    if (!value || Number.isNaN(value.getTime())) {
      this.preferences.reminderTime = '';
      return;
    }

    const hours = String(value.getHours()).padStart(2, '0');
    const minutes = String(value.getMinutes()).padStart(2, '0');

    this.preferences.reminderTime = `${hours}:${minutes}`;
  }

  toggleDay(day: number): void {
    if (!this.preferences) return;

    const selected = this.preferences.reminderDays.split(',').map(Number);

    let updated: number[];

    if (selected.includes(day)) {
      if (selected.length === 1) return;
      updated = selected.filter((value) => value !== day);
    } else {
      updated = [...selected, day];
    }

    this.preferences.reminderDays = updated.sort((a, b) => a - b).join(',');

    this.success.set('');
  }

  async save(): Promise<void> {
    if (!this.preferences || this.saving()) return;

    if (!this.reminderTimeValue || Number.isNaN(this.reminderTimeValue.getTime())) {
      this.error.set('Please select a valid reminder time.');
      return;
    }

    this.error.set('');
    this.success.set('');
    this.saving.set(true);

    try {
      this.preferences = await firstValueFrom(
        this.service.saveNotificationPreferences({
          ...this.preferences,
        }),
      );

      this.initializeReminderTime();

      this.success.set('Notification preferences saved.');
    } catch {
      this.error.set('Unable to save notification preferences.');
    } finally {
      this.saving.set(false);
    }
  }
}
