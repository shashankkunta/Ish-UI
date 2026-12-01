
import {
  Component,
  computed,
  effect,
  inject,
  input,
  signal
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import {
  ChapterLearning,
  ChapterTimelineEvent,
  ChapterTimelineEventType
} from '../../../../core/services/chapter-learning';

@Component({
  selector: 'app-chapter-timeline',
  imports: [MatIconModule],
  templateUrl: './chapter-timeline.html',
  styleUrl: './chapter-timeline.scss'
})
export class ChapterTimeline {
  readonly chapterId = input.required<number>();

  private readonly chapterLearning = inject(ChapterLearning);

  readonly activities = signal<ChapterTimelineEvent[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');

  readonly totalActivities = computed(
    () => this.activities().length
  );

  readonly lessonActivities = computed(
    () => this.activities().filter(
      item => item.type.startsWith('LESSON_')
    ).length
  );

  readonly questionActivities = computed(
    () => this.activities().filter(
      item => item.type === 'QUESTION_ASKED'
    ).length
  );

  readonly noteActivities = computed(
    () => this.activities().filter(
      item => item.type === 'NOTE_UPDATED'
    ).length
  );

  private requestVersion = 0;

  constructor() {
    effect(() => {
      const chapterId = this.chapterId();
      void this.loadTimeline(chapterId);
    });
  }

  async loadTimeline(
    chapterId = this.chapterId()
  ): Promise<void> {
    const version = ++this.requestVersion;

    this.loading.set(true);
    this.error.set('');
    this.activities.set([]);

    try {
      const events = await this.chapterLearning.getTimeline(chapterId);

      if (version !== this.requestVersion) {
        return;
      }

      this.activities.set(events);
    } catch (error) {
      if (version !== this.requestVersion) {
        return;
      }

      console.error('Timeline load failed:', error);

      this.error.set(
        'Unable to load your learning timeline. Please try again.'
      );
    } finally {
      if (version === this.requestVersion) {
        this.loading.set(false);
      }
    }
  }

  iconFor(type: ChapterTimelineEventType): string {
    switch (type) {
      case 'LESSON_STARTED':
        return '▶';
      case 'LESSON_COMPLETED':
        return '✓';
      case 'LESSON_PROGRESS':
        return '↗';
      case 'NOTE_UPDATED':
        return '✎';
      case 'QUESTION_ASKED':
        return '?';
      default:
        return '•';
    }
  }

  formatDate(value: string): string {
    if (!value) {
      return '';
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return value;
    }

    return date.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });
  }
}
