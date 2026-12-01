
import {
  Component,
  computed,
  inject,
  OnInit,
  signal
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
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
  selector: 'app-exam-list',
  standalone: true,
  imports: [RouterLink, MatIconModule, MatTooltipModule],
  templateUrl: './exam-list.html',
  styleUrl: './exam-list.scss'
})
export class ExamList implements OnInit {

  // =========================
  // SERVICES
  // =========================

  private readonly examService =
    inject(ExamService);

  private readonly backendExamService =
    inject(BackendExamService);

  // =========================
  // LEARNING SUBJECTS
  // =========================

  readonly learningSubjects =
    signal<ExamLearningSubject[]>([]);


// =========================
// AVAILABLE SUBJECT CATALOG
// =========================

readonly catalogSubjects =
  signal<ExamLearningSubject[]>([]);

readonly loadingCatalogSubjects =
  signal(false);

readonly catalogSubjectsError =
  signal('');

readonly popularCatalogSubjects = computed(
  () => this.catalogSubjects().slice(0, 6)
);

readonly hasEnrolledSubjects = computed(
  () => this.learningSubjects().length > 0
);


  readonly loadingLearningSubjects =
    signal(false);

  readonly learningSubjectsError =
    signal('');

  readonly totalLearningSubjects = computed(
    () => this.learningSubjects().length
  );

  readonly totalCompletedLearningLessons = computed(
    () => this.learningSubjects().reduce(
      (total, subject) =>
        total + subject.completedLessons,
      0
    )
  );

  // =========================
  // AI EXAM HISTORY
  // =========================

  readonly aiExamHistory =
    signal<BackendExamHistoryItem[]>([]);

  readonly loadingAiHistory =
    signal(false);

  readonly aiHistoryError =
    signal('');

  readonly aiCompletedExams = computed(
    () => this.aiExamHistory().length
  );

  readonly aiPassedExams = computed(
    () => this.aiExamHistory()
      .filter(attempt => attempt.passed)
      .length
  );

  readonly aiAverageScore = computed(() => {
    const attempts = this.aiExamHistory();

    if (attempts.length === 0) {
      return 0;
    }

    const total = attempts.reduce(
      (sum, attempt) =>
        sum + attempt.scorePercentage,
      0
    );

    return Math.round(
      total / attempts.length
    );
  });

  readonly aiPassRate = computed(() => {
    const total = this.aiCompletedExams();

    if (total === 0) {
      return 0;
    }

    return Math.round(
      this.aiPassedExams() / total * 100
    );
  });

  readonly aiTotalQuestions = computed(
    () => this.aiExamHistory().reduce(
      (total, attempt) =>
        total + attempt.totalQuestions,
      0
    )
  );

  readonly aiCorrectAnswers = computed(
    () => this.aiExamHistory().reduce(
      (total, attempt) =>
        total + attempt.correctAnswers,
      0
    )
  );

  // =========================
  // PERSONALIZED LEARNING INSIGHTS
  // =========================

  readonly weakTopics =
    signal<BackendTopicPerformance[]>([]);

  readonly loadingWeakTopics =
    signal(false);

  readonly weakTopicsError =
    signal('');

  readonly totalTopicsPracticed = computed(
    () => this.weakTopics().length
  );

  readonly topicsNeedingReview = computed(
    () => this.weakTopics()
      .filter(topic => topic.needsReview)
      .length
  );

  readonly priorityTopics = computed(
    () => this.weakTopics()
      .filter(topic => topic.needsReview)
      .slice(0, 5)
  );

  readonly strongestTopics = computed(
    () => [...this.weakTopics()]
      .filter(topic => !topic.needsReview)
      .sort(
        (a, b) =>
          b.accuracyPercentage - a.accuracyPercentage
      )
      .slice(0, 3)
  );

  // =========================
  // INITIALIZATION
  // =========================

ngOnInit(): void {
  void this.loadLearningSubjects();
  void this.loadCatalogSubjects();
  void this.loadAiExamHistory();
  void this.loadWeakTopics();
}


async loadCatalogSubjects(): Promise<void> {
  this.loadingCatalogSubjects.set(true);
  this.catalogSubjectsError.set('');

  try {
    const subjects =
      await this.examService.getLearningSubjects();

    this.catalogSubjects.set(subjects);

  } catch (error) {
    console.error(
      'Unable to load available learning paths:',
      error
    );

    this.catalogSubjects.set([]);

    this.catalogSubjectsError.set(
      'Unable to load available learning paths.'
    );

  } finally {
    this.loadingCatalogSubjects.set(false);
  }
}


async loadLearningSubjects(): Promise<void> {
  this.loadingLearningSubjects.set(true);
  this.learningSubjectsError.set('');

  try {
    const subjects =
      await this.examService.getEnrolledLearningSubjects();

    this.learningSubjects.set(subjects);

  } catch (error) {
    console.error(
      'Unable to load enrolled learning subjects:',
      error
    );

    this.learningSubjects.set([]);

    this.learningSubjectsError.set(
      'Unable to load your enrolled learning paths.'
    );

  } finally {
    this.loadingLearningSubjects.set(false);
  }
}


  // =========================
  // LOAD AI EXAM HISTORY
  // =========================

  async loadAiExamHistory(): Promise<void> {
    this.loadingAiHistory.set(true);
    this.aiHistoryError.set('');

    try {
      const response = await firstValueFrom(
        this.backendExamService.getExamHistory()
      );

      this.aiExamHistory.set(
        response.attempts
      );

    } catch (error) {
      console.error(
        'Unable to load AI exam history:',
        error
      );

      this.aiHistoryError.set(
        'Unable to load AI exam history.'
      );

    } finally {
      this.loadingAiHistory.set(false);
    }
  }

  // =========================
  // LOAD WEAK TOPICS
  // =========================

  async loadWeakTopics(): Promise<void> {
    this.loadingWeakTopics.set(true);
    this.weakTopicsError.set('');

    try {
      const response = await firstValueFrom(
        this.backendExamService.getWeakTopics()
      );

      this.weakTopics.set(
        response.topics
      );

    } catch (error) {
      console.error(
        'Unable to load weak-topic analysis:',
        error
      );

      this.weakTopicsError.set(
        'Unable to load learning insights.'
      );

    } finally {
      this.loadingWeakTopics.set(false);
    }
  }

  // =========================
  // TOPIC RECOMMENDATIONS
  // =========================

  getTopicRecommendation(
    topic: BackendTopicPerformance
  ): string {

    if (topic.totalQuestions < 3) {
      return 'Practice more questions to better understand your progress.';
    }

    if (topic.accuracyPercentage < 50) {
      return 'Review this topic carefully, then try an easier practice quiz.';
    }

    if (topic.accuracyPercentage < 75) {
      return 'Review the questions you missed and practice this topic again.';
    }

    return 'Good progress! Keep practicing to maintain your understanding.';
  }


  
readonly subjectNameMap = computed(() => {
  const subjects = [
    ...this.catalogSubjects(),
    ...this.learningSubjects()
  ];

  return new Map<number, string>(
    subjects.map(subject => [
      subject.id,
      subject.name
    ])
  );
});


  getSubjectName(subjectId: number): string {
    return this.subjectNameMap().get(subjectId)
      ?? `Subject #${subjectId}`;
  }


  // =========================
  // AI EXAM HELPERS
  // =========================

  
getAiExamTitle(
  attempt: BackendExamHistoryItem
): string {
  const subjectName =
    this.getSubjectName(attempt.subjectId);

  return attempt.mode === 'PRACTICE'
    ? `${subjectName} - Practice Quiz`
    : `${subjectName} - AI Exam`;
}


  formatAiExamDate(
    dateString: string
  ): string {
    if (!dateString) {
      return 'Date unavailable';
    }

    const date = new Date(dateString);

    if (Number.isNaN(date.getTime())) {
      return 'Date unavailable';
    }

    return date.toLocaleString();
  }
}
