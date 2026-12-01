import { environment } from '../../../environments/environment';
import {
  Injectable,
  computed,
  inject
} from '@angular/core';

import { HttpClient } from '@angular/common/http';

import { Observable } from 'rxjs';

import {
  LearningRecommendationService
} from './learning-recommendation';

import {
  TopicMasteryService
} from './topic-mastery';

import {
  ExamService
} from './exam';

import {
  CourseDraft,
  CourseLevel
} from '../models/custom-learning-path';


// ======================================
// LEARNING PATH ACTIONS
// ======================================

export type LearningPathAction =
  | 'lesson'
  | 'practice'
  | 'exam';


// ======================================
// EXAM-BASED LEARNING PATH STEP
// ======================================

export interface LearningPathStep {
  id: string;
  subject: string;
  topic: string;
  title: string;
  description: string;
  action: LearningPathAction;
  route: string;
  priority: number;
  status: 'recommended' | 'next' | 'completed';
}


// ======================================
// CLASSROOM PREPARATION
// ======================================

export interface PrepareLessonRequest {
  courseId: string;
  courseTopic: string;
  courseGoal: string;
  level: CourseLevel;
  moduleId: string;
  moduleTitle: string;
  lessonId: string;
  lessonTitle: string;
}

export interface PrepareLessonResponse {
  lessonId: number;
}


// ======================================
// PERSONALIZED LEARNING PATH REQUEST
// ======================================

export interface GenerateLearningPathRequest {

  // Required educational information

  goal: string;
  topic: string;
  level: CourseLevel;

  // Optional target duration.
  // Null allows Ish to recommend a duration.

  durationWeeks?: number | null;

  // Study hours used for the initial
  // schedule recommendation.

  hoursPerDay: number;

  // Additional educational preferences

  learningObjective?: string | null;

  existingKnowledge?: string[];

  preferredTopics?: string[];

  excludedTopics?: string[];

  preferences?: Record<string, string>;
}


// ======================================
// LEARNING PATH SERVICE
// ======================================

@Injectable({
  providedIn: 'root'
})
export class LearningPathService {

  private readonly http = inject(HttpClient);

  private readonly baseUrl =
    `${environment.apiUrl}/learning-paths`;

  private readonly recommendations = inject(
    LearningRecommendationService
  );

  private readonly masteryService = inject(
    TopicMasteryService
  );

  private readonly examService = inject(
    ExamService
  );


  // ======================================
  // EXISTING EXAM-BASED LEARNING PATH
  // ======================================

  readonly steps = computed<LearningPathStep[]>(() => {

    const weakTopics =
      this.recommendations.recommendations();

    const mastery =
      this.masteryService.mastery();

    const attempts =
      this.examService.attempts();

    const steps: LearningPathStep[] = [];

    for (const item of weakTopics) {

      const key =
        `${item.subject}:${item.topic}`;

      const topicMastery = mastery.find(
        value => value.key === key
      );

      const mastered =
        topicMastery?.level === 'mastered';

      if (item.lessonId !== null) {

        steps.push({

          id: `${key}:lesson`,

          subject: item.subject,

          topic: item.topic,

          title: `Review ${item.topic}`,

          description:
            'Revisit this topic with your AI teacher.',

          action: 'lesson',

          route: `/classroom/${item.lessonId}`,

          priority: item.accuracy,

          status: mastered
            ? 'completed'
            : 'recommended'

        });
      }

      steps.push({

        id: `${key}:practice`,

        subject: item.subject,

        topic: item.topic,

        title: `Practice ${item.topic}`,

        description:
          'Complete a targeted quiz to strengthen your understanding.',

        action: 'practice',

        route: '/exams/practice',

        priority: item.accuracy + 0.1,

        status: mastered
          ? 'completed'
          : 'next'

      });
    }

    const subjects = new Set(
      weakTopics.map(item => item.subject)
    );

    for (const subject of subjects) {

      const availableExams = this.examService
        .getExams()
        .filter(
          exam =>
            exam.subject === subject &&
            exam.type !== 'adaptive'
        );

      const exam = availableExams.find(
        value => value.type === 'chapter'
      ) ?? availableExams[0];

      if (!exam) {
        continue;
      }

      const hasAttempt = attempts.some(
        attempt => attempt.examId === exam.id
      );

      steps.push({

        id: `${subject}:reassessment`,

        subject,

        topic: 'Reassessment',

        title: `Reassess ${subject}`,

        description:
          'Retake a formal exam after completing revision.',

        action: 'exam',

        route: `/exams/${exam.id}/take`,

        priority: 110,

        status: hasAttempt
          ? 'next'
          : 'recommended'

      });
    }

    return steps.sort(
      (a, b) => a.priority - b.priority
    );
  });


  // ======================================
  // LEARNING PATH PROGRESS
  // ======================================

  readonly completedCount = computed(() =>

    this.steps().filter(
      step => step.status === 'completed'
    ).length

  );

  readonly progressPercentage = computed(() => {

    const steps = this.steps();

    if (!steps.length) {
      return 0;
    }

    return Math.round(
      (this.completedCount() / steps.length) * 100
    );
  });


  // ======================================
  // AI PERSONALIZED COURSE GENERATION
  // ======================================

  generateCourse(
    request: GenerateLearningPathRequest
  ): Observable<CourseDraft> {

    return this.http.post<CourseDraft>(
      `${this.baseUrl}/generate`,
      request
    );
  }


  // ======================================
  // PREPARE CLASSROOM LESSON
  // ======================================

  prepareLesson(
    request: PrepareLessonRequest
  ): Observable<PrepareLessonResponse> {

    return this.http.post<PrepareLessonResponse>(
      `${this.baseUrl}/prepare-lesson`,
      request
    );
  }
}