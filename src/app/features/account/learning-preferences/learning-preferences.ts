import { Component, OnInit, inject, signal, effect } from '@angular/core';

import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

import {
  AccountSettingsService,
  LearningPreferences,
  LearningGoal,
  DifficultyLevel,
} from '../../../core/services/account-settings';

@Component({
  selector: 'app-learning-preferences',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './learning-preferences.html',
  styleUrl: './learning-preferences.scss',
})
export class LearningPreferencesComponent implements OnInit {
  private readonly service = inject(AccountSettingsService);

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

  preferences: LearningPreferences | null = null;

  readonly goals: {
    value: LearningGoal;
    label: string;
    description: string;
    icon: string;
  }[] = [
    {
      value: 'BUILD_SKILLS',
      label: 'Build Skills',
      description: 'Develop knowledge and practical abilities.',
      icon: 'construction',
    },
    {
      value: 'EXAM_PREPARATION',
      label: 'Prepare for Exams',
      description: 'Study lessons and strengthen exam readiness.',
      icon: 'quiz',
    },
    {
      value: 'CAREER_GROWTH',
      label: 'Career Growth',
      description: 'Learn skills for professional development.',
      icon: 'work',
    },
    {
      value: 'PERSONAL_INTEREST',
      label: 'Personal Interest',
      description: 'Explore subjects that interest you.',
      icon: 'auto_stories',
    },
  ];

  readonly levels: {
    value: DifficultyLevel;
    label: string;
    description: string;
  }[] = [
    {
      value: 'BEGINNER',
      label: 'Beginner',
      description: 'Start with the fundamentals.',
    },
    {
      value: 'INTERMEDIATE',
      label: 'Intermediate',
      description: 'Build on existing knowledge.',
    },
    {
      value: 'ADVANCED',
      label: 'Advanced',
      description: 'Explore challenging concepts.',
    },
  ];

  readonly days = [
    { value: 1, label: 'Mon' },
    { value: 2, label: 'Tue' },
    { value: 3, label: 'Wed' },
    { value: 4, label: 'Thu' },
    { value: 5, label: 'Fri' },
    { value: 6, label: 'Sat' },
    { value: 7, label: 'Sun' },
  ];

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    this.success.set('');

    try {
      this.preferences = await firstValueFrom(this.service.getLearningPreferences());
    } catch {
      this.error.set('Unable to load learning preferences. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }

  selectGoal(goal: LearningGoal): void {
    if (!this.preferences) return;
    this.preferences.learningGoal = goal;
    this.success.set('');
  }

  selectLevel(level: DifficultyLevel): void {
    if (!this.preferences) return;
    this.preferences.difficultyLevel = level;
    this.success.set('');
  }

  hasDay(day: number): boolean {
    return this.preferences?.studyDays.includes(day) ?? false;
  }

  toggleDay(day: number): void {
    if (!this.preferences) return;

    const selected = this.preferences.studyDays;

    if (selected.includes(day)) {
      if (selected.length === 1) return;

      this.preferences.studyDays = selected.filter((value) => value !== day);
    } else {
      this.preferences.studyDays = [...selected, day].sort((a, b) => a - b);
    }

    this.success.set('');
  }

  async save(): Promise<void> {
    if (!this.preferences || this.saving()) return;

    this.error.set('');
    this.success.set('');

    if (
      this.preferences.dailyStudyMinutes < 10 ||
      this.preferences.dailyStudyMinutes > 240 ||
      this.preferences.sessionMinutes < 10 ||
      this.preferences.sessionMinutes > 120 ||
      this.preferences.studyDays.length === 0
    ) {
      this.error.set('Please enter valid study durations and select a study day.');
      return;
    }

    this.saving.set(true);

    try {
      const saved = await firstValueFrom(
        this.service.saveLearningPreferences({
          ...this.preferences,
          studyDays: [...this.preferences.studyDays],
        }),
      );

      this.preferences = saved;
      this.success.set('Learning preferences saved successfully.');
    } catch {
      this.error.set('Unable to save learning preferences. Please try again.');
    } finally {
      this.saving.set(false);
    }
  }
}
