
import {
  Component,
  computed,
  inject,
  OnInit,
  signal
} from '@angular/core';
import { BackButton } from '../../../shared/components/back-button/back-button';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import {
  ExamService,
  ExamLearningSubject
} from '../../../core/services/exam';

import {
  BackendExamService
} from '../../../core/services/backend-exam-service';

import {
  BackendExamHistoryItem,
  BackendTopicPerformance
} from '../../../core/models/backend-exam';

@Component({
  selector: 'app-exam-analytics',
  standalone: true,
  imports: [RouterLink,MatIcon, BackButton],
  templateUrl: './exam-analytics.html',
  styleUrl: './exam-analytics.scss'
})
export class ExamAnalytics implements OnInit {

  readonly examService = inject(ExamService);

  private readonly backendExamService =
    inject(BackendExamService);

  readonly analyticsLoading = signal(true);
  readonly analyticsError = signal('');

  readonly attemptsState =
    signal<BackendExamHistoryItem[]>([]);

  readonly topicsState =
    signal<BackendTopicPerformance[]>([]);

  readonly catalogSubjects =
    signal<ExamLearningSubject[]>([]);

  readonly subjectsError = signal('');
  readonly topicsError = signal('');

  readonly subjectNameMap = computed(() =>
    new Map<number, string>(
      this.catalogSubjects().map(subject => [
        subject.id,
        subject.name
      ])
    )
  );

  readonly attempts = computed(() =>
    [...this.attemptsState()].sort(
      (a, b) =>
        this.dateValue(b.submittedAt) -
        this.dateValue(a.submittedAt)
    )
  );

  readonly totalAttempts = computed(
    () => this.attempts().length
  );

  readonly passedAttempts = computed(
    () => this.attempts().filter(
      attempt => attempt.passed
    ).length
  );

  readonly passRate = computed(() => {
    const total = this.totalAttempts();

    return total === 0
      ? 0
      : Math.round(
          this.passedAttempts() / total * 100
        );
  });

  readonly averageScore = computed(() => {
    const attempts = this.attempts();

    if (!attempts.length) {
      return 0;
    }

    return Math.round(
      attempts.reduce(
        (sum, attempt) =>
          sum + attempt.scorePercentage,
        0
      ) / attempts.length
    );
  });

  readonly bestScore = computed(() => {
    const scores = this.attempts().map(
      attempt => attempt.scorePercentage
    );

    return scores.length
      ? Math.max(...scores)
      : 0;
  });

  readonly totalQuestions = computed(
    () => this.attempts().reduce(
      (sum, attempt) =>
        sum + attempt.totalQuestions,
      0
    )
  );

  readonly correctAnswers = computed(
    () => this.attempts().reduce(
      (sum, attempt) =>
        sum + attempt.correctAnswers,
      0
    )
  );

  readonly questionAccuracy = computed(() => {
    const total = this.totalQuestions();

    return total === 0
      ? 0
      : Math.round(
          this.correctAnswers() / total * 100
        );
  });

  readonly subjectPerformance = computed(() => {
    const groups = new Map<number, {
      subjectId: number;
      totalScore: number;
      attempts: number;
      passed: number;
      best: number;
    }>();

    for (const attempt of this.attempts()) {
      const existing = groups.get(
        attempt.subjectId
      );

      if (existing) {
        existing.totalScore += attempt.scorePercentage;
        existing.attempts++;
        existing.passed += attempt.passed ? 1 : 0;
        existing.best = Math.max(
          existing.best,
          attempt.scorePercentage
        );
      } else {
        groups.set(attempt.subjectId, {
          subjectId: attempt.subjectId,
          totalScore: attempt.scorePercentage,
          attempts: 1,
          passed: attempt.passed ? 1 : 0,
          best: attempt.scorePercentage
        });
      }
    }

    return [...groups.values()]
      .map(group => {
        const average = Math.round(
          group.totalScore / group.attempts
        );

        return {
          subjectId: group.subjectId,
          subject: this.getSubjectName(group.subjectId),
          attempts: group.attempts,
          average,
          best: group.best,
          passed: group.passed,
          needsPractice: average < 70
        };
      })
      .sort(
        (a, b) => a.average - b.average
      );
  });

  readonly recommendedTopics = computed(() =>
    [...this.topicsState()]
      .filter(topic => topic.needsReview)
      .sort(
        (a, b) =>
          a.accuracyPercentage -
          b.accuracyPercentage
      )
      .slice(0, 6)
      .map(topic => ({
        subjectId: topic.subjectId,
        subject: this.getSubjectName(topic.subjectId),
        topic: topic.topic,
        accuracy: topic.accuracyPercentage,
        incorrectAnswers: topic.incorrectAnswers,
        totalQuestions: topic.totalQuestions,
        message: this.getTopicRecommendation(topic)
      }))
  );

  readonly strongestTopics = computed(() =>
    [...this.topicsState()]
      .filter(topic => !topic.needsReview)
      .sort(
        (a, b) =>
          b.accuracyPercentage -
          a.accuracyPercentage
      )
      .slice(0, 3)
  );

  readonly recentAttempts = computed(
    () => this.attempts().slice(0, 10)
  );

  // Compares the latest five attempts with
  // the five attempts immediately before them.
  readonly improvement = computed(() => {
    const attempts = this.attempts();

    if (attempts.length < 2) {
      return null;
    }

    const count = Math.min(
      5,
      Math.floor(attempts.length / 2)
    );

    const recent = attempts.slice(0, count);
    const previous = attempts.slice(count, count * 2);

    const average = (
      items: BackendExamHistoryItem[]
    ): number =>
      items.reduce(
        (sum, item) =>
          sum + item.scorePercentage,
        0
      ) / items.length;

    return Math.round(
      average(recent) - average(previous)
    );
  });

  async ngOnInit(): Promise<void> {
    await this.loadAnalytics();
  }

  async loadAnalytics(): Promise<void> {
    if (this.analyticsLoading() &&
        this.attemptsState().length > 0) {
      return;
    }

    this.analyticsLoading.set(true);
    this.analyticsError.set('');
    this.subjectsError.set('');
    this.topicsError.set('');

    try {
      const history = await firstValueFrom(
        this.backendExamService.getExamHistory()
      );

      this.attemptsState.set(
        history.attempts ?? []
      );

    } catch (error) {
      console.error(
        '[ExamAnalytics] History load failed:',
        error
      );

      this.analyticsError.set(
        'Unable to load your saved exam history.'
      );

      this.analyticsLoading.set(false);
      return;
    }

    const [subjectsResult, topicsResult] =
      await Promise.allSettled([
        this.examService.getLearningSubjects(),
        firstValueFrom(
          this.backendExamService.getWeakTopics()
        )
      ]);

    if (subjectsResult.status === 'fulfilled') {
      this.catalogSubjects.set(
        subjectsResult.value
      );
    } else {
      console.error(
        '[ExamAnalytics] Subjects load failed:',
        subjectsResult.reason
      );

      this.subjectsError.set(
        'Some subject names are unavailable.'
      );
    }

    if (topicsResult.status === 'fulfilled') {
      this.topicsState.set(
        topicsResult.value.topics ?? []
      );
    } else {
      console.error(
        '[ExamAnalytics] Topic analysis failed:',
        topicsResult.reason
      );

      this.topicsError.set(
        'Topic recommendations are temporarily unavailable.'
      );
    }

    this.analyticsLoading.set(false);
  }

  getSubjectName(subjectId: number): string {
    return this.subjectNameMap().get(subjectId)
      ?? `Subject #${subjectId}`;
  }

  getAiExamTitle(
    attempt: BackendExamHistoryItem
  ): string {
    const subject = this.getSubjectName(
      attempt.subjectId
    );

    return attempt.mode === 'PRACTICE'
      ? `${subject} - Practice Quiz`
      : `${subject} - AI Exam`;
  }

  getTopicRecommendation(
    topic: BackendTopicPerformance
  ): string {
    if (topic.totalQuestions < 3) {
      return 'Practice more questions to build a reliable picture of your understanding.';
    }

    if (topic.accuracyPercentage < 50) {
      return 'Review the fundamentals of this topic, then try a practice quiz.';
    }

    if (topic.accuracyPercentage < 75) {
      return 'Review missed questions and practice this topic again.';
    }

    return 'Keep practicing to maintain your progress.';
  }

  formatDate(value: string): string {
    if (!value) {
      return 'Date unavailable';
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return 'Date unavailable';
    }

    return date.toLocaleDateString(
      'en-US',
      {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      }
    );
  }

  private dateValue(value: string): number {
    const time = Date.parse(value);
    return Number.isNaN(time) ? 0 : time;
  }
}
