import { environment } from '../../../environments/environment';

import {
  Injectable,
  computed,
  inject,
  signal
} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import {
  BackendExamService
} from './backend-exam-service';

import {
  BackendTopicPerformance
} from '../models/backend-exam';

export type AdaptiveDifficulty =
  | 'EASY'
  | 'MEDIUM'
  | 'HARD';

export interface AdaptivePracticeTopic {
  key: string;
  subjectId: number;
  topic: string;
  accuracy: number;
  questionCount: number;
  incorrectAnswers: number;
  skippedQuestions: number;
  difficulty: AdaptiveDifficulty;
  needsReview: boolean;
  lessonId: number | null;
}

export interface AdaptiveTopicProgress {
  subjectId: number;
  lessonId: number | null;
  topic: string;
  practiceCount: number;
  previousAccuracy: number;
  latestAccuracy: number;
  improvement: number;
  totalQuestions: number;
  masteryLevel: 'NEEDS_PRACTICE' | 'DEVELOPING' | 'MASTERED';
}

export interface AdaptiveProgressResponse {
  totalTopics: number;
  improvedTopics: number;
  masteredTopics: number;
  topics: AdaptiveTopicProgress[];
}

@Injectable({
  providedIn: 'root'
})
export class AdaptiveExamService {

  private readonly backendExamService =
    inject(BackendExamService);

  private readonly topicResults =
    signal<BackendTopicPerformance[]>([]);
    private readonly http = inject(HttpClient);
    readonly progress = signal<AdaptiveProgressResponse | null>(null);
    private readonly apiUrl =
    `${environment.apiUrl}/exams/attempts/adaptive-progress`;

  readonly loading = signal(false);

  readonly error = signal<string | null>(null);

  readonly practiceTopics =
    computed<AdaptivePracticeTopic[]>(() => {

      return this.topicResults()
        .filter(topic => topic.needsReview)
        .map(topic => ({
          key: `${topic.subjectId}:${topic.topic}`,
          subjectId: topic.subjectId,
          lessonId: topic.lessonId,
          topic: topic.topic,
          accuracy: topic.accuracyPercentage,
          questionCount: topic.totalQuestions,
          incorrectAnswers: topic.incorrectAnswers,
          skippedQuestions: topic.skippedQuestions,
          difficulty: this.getRecommendedDifficulty(
            topic.accuracyPercentage
          ),
          needsReview: topic.needsReview
        }))
        .sort(
          (a, b) =>
            a.accuracy - b.accuracy
        );
    });

  getRecommendedDifficulty(
    accuracyPercentage: number
  ): AdaptiveDifficulty {

    if (accuracyPercentage < 50) {
      return 'EASY';
    }

    if (accuracyPercentage < 80) {
      return 'MEDIUM';
    }

    return 'HARD';
  }

  async loadPracticeTopics(): Promise<void> {
    this.loading.set(true);
    this.error.set('');

    try {
      const response = await firstValueFrom(
        this.backendExamService.getWeakTopics()
      );

      this.topicResults.set(
        response.topics
      );

    } catch (error) {
      console.error(
        'Unable to load adaptive practice topics:',
        error
      );

      this.error.set(
        'Unable to load practice recommendations.'
      );

    } finally {
      this.loading.set(false);
    }
  }

  async loadProgress(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);

    try {
      const response = await firstValueFrom(
        this.http.get<AdaptiveProgressResponse>(this.apiUrl)
      );

      this.progress.set(response);

    } catch (error) {
      console.error('Unable to load adaptive progress:', error);

      this.error.set(
        'Unable to load your practice progress.'
      );

    } finally {
      this.loading.set(false);
    }
  }
}
