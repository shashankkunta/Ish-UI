
import {
  Component,
  computed,
  inject,
  OnInit,
  signal
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import {
  firstValueFrom
} from 'rxjs';

import {
  RouterLink
} from '@angular/router';

import {
  LessonService
} from '../../../core/services/lesson';

import {
  LearningPathService
} from '../../../core/services/learning-path';

import {
  CustomLearningPathService
} from '../../../core/services/custom-learning-path';

@Component({
  selector: 'app-learning-path',
  standalone: true,
  imports: [RouterLink, MatIconModule],
  templateUrl: './learning-path.html',
  styleUrl: './learning-path.scss'
})
export class LearningPath implements OnInit {

  // =====================================
  // SERVICES
  // =====================================

  readonly learningPathService = inject(
    LearningPathService
  );

  readonly customCourseService = inject(
    CustomLearningPathService
  );

  private readonly lessonService = inject(
    LessonService
  );

  // =====================================
  // AI RECOMMENDED REVISION PATH
  // =====================================

  readonly steps =
    this.learningPathService.steps;

  readonly completedCount =
    this.learningPathService.completedCount;

  readonly progressPercentage =
    this.learningPathService.progressPercentage;

  readonly totalSteps = computed(
    () => this.steps().length
  );

  // =====================================
  // STUDENT-CREATED LEARNING PATHS
  // =====================================

  readonly createdCourses =
    this.customCourseService.courses;

  // =====================================
  // ACTUAL COURSE PROGRESS
  // =====================================

  readonly totalCourseLessons =
    this.customCourseService.totalLessons;

  readonly completedCourseLessons =
    this.customCourseService.completedLessons;

  readonly courseProgressPercentage =
    this.customCourseService.overallProgress;

  // =====================================
  // INITIAL PAGE LOADING
  // =====================================

  readonly initializing = signal(true);

  readonly initializationError = signal('');

  // =====================================
  // INITIALIZE
  // =====================================

  async ngOnInit(): Promise<void> {
    await this.loadPageData();
  }

  async loadPageData(): Promise<void> {
    this.initializing.set(true);
    this.initializationError.set('');

    const results = await Promise.allSettled([
      firstValueFrom(
        this.customCourseService.loadMyCourses()
      ),
      this.lessonService.refreshProgress()
    ]);

    const failures = results.filter(
      result => result.status === 'rejected'
    );

    if (failures.length > 0) {
      console.error(
        '[LearningPath] Some data could not load:',
        failures
      );

      this.initializationError.set(
        'Some learning progress data could not be loaded.'
      );
    }

    this.initializing.set(false);
  }

  // =====================================
  // ACTION LABEL
  // =====================================

  getActionLabel(action: string): string {
    switch (action) {
      case 'lesson':
        return 'Open AI Classroom';

      case 'practice':
        return 'Start Practice';

      case 'exam':
        return 'Take Exam';

      default:
        return 'Continue';
    }
  }

  // =====================================
  // ACTION ICON
  // =====================================

  getActionIcon(action: string): string {
    switch (action) {
      case 'lesson':
        return '🎓';

      case 'practice':
        return '🎯';

      case 'exam':
        return '📝';

      default:
        return '📚';
    }
  }
}
