
import {
  Injectable,
  computed,
  inject,
  signal
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  BackendExamService
} from './backend-exam-service';
import {
  BackendTopicPerformance
} from '../models/backend-exam';

export type MasteryLevel =
  | 'not-assessed'
  | 'needs-practice'
  | 'developing'
  | 'mastered';

export interface TopicMastery {
  key: string;
  subject: string;
  subjectId: number;
  topic: string;
  score: number;
  level: MasteryLevel;
  practiceCount: number;
  latestScore: number | null;
  previousScore: number | null;
  improvement: number | null;
}

@Injectable({
  providedIn: 'root'
})
export class TopicMasteryService {

  private readonly backendExamService =
    inject(BackendExamService);

  private readonly topicResults =
    signal<BackendTopicPerformance[]>([]);
      private readonly subjectNames =
    signal<Map<number, string>>(new Map());

  readonly loading = signal(false);

  readonly error = signal('');

  readonly mastery = computed<TopicMastery[]>(() =>
    this.topicResults()
      .map(topic => {
        const score = topic.accuracyPercentage;

        const level: MasteryLevel =
          score >= 85
            ? 'mastered'
            : score >= 60
              ? 'developing'
              : 'needs-practice';

        return {
  key: `${topic.subjectId}:${topic.topic}`,
  subject: this.subjectNames().get(topic.subjectId)
    ?? `Subject #${topic.subjectId}`,
  subjectId: topic.subjectId,
  topic: topic.topic,
  score,
  level,
  practiceCount: 0,
  latestScore: null,
  previousScore: null,
  improvement: null
};
      })
      .sort((a, b) => a.score - b.score)
  );

  async loadMastery(): Promise<void> {
    this.loading.set(true);
    this.error.set('');

    try {
      const response = await firstValueFrom(
        this.backendExamService.getWeakTopics()
      );

      this.topicResults.set(response.topics);

    } catch (error) {
      console.error(
        'Unable to load topic mastery:',
        error
      );

      this.error.set(
        'Unable to load topic mastery.'
      );

    } finally {
      this.loading.set(false);
    }
  }
}
