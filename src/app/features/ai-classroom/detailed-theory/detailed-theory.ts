import { MarkdownRenderer } from '../../../shared/components/markdown-renderer/markdown-renderer';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  ElementRef,
  viewChild,
  afterNextRender,
  Injector,
} from '@angular/core';

import { HttpErrorResponse } from '@angular/common/http';
import { MatIconModule } from '@angular/material/icon';
import { catchError, throwError } from 'rxjs';

import { LessonTheoryApiService } from '../../../core/services/lesson-theory-api';

import type {
  LessonTheoryResponse,
  LessonTheoryTab,
  LessonTheoryLoadingState,
} from '../../../core/models/lesson-theory';

export type TheoryPlaybackState =
  'idle' | 'loading' | 'teaching' | 'paused' | 'completed' | 'error';

@Component({
  selector: 'app-detailed-theory',
  standalone: true,
  imports: [MatIconModule, MarkdownRenderer],
  templateUrl: './detailed-theory.html',
  styleUrl: './detailed-theory.scss',
})
export class DetailedTheory {
  private readonly api = inject(LessonTheoryApiService);
  private readonly injector = inject(Injector);

  private readonly readingArea = viewChild<ElementRef<HTMLDivElement>>('readingArea');

  private readonly tabContent = viewChild<ElementRef<HTMLDivElement>>('tabContent');

  readonly lessonId = input.required<number>();
  readonly stepId = input.required<number>();

  readonly saving = input(false);
  readonly saveError = input('');
  readonly saveSuccess = input('');
  readonly teachingEnabled = input(false);

  // ==============================================
  // THEORY PLAYBACK INPUTS
  // ==============================================

  readonly playbackState = input<TheoryPlaybackState>('idle');

  readonly activeSentenceIndex = input<number>(-1);

  readonly playbackError = input<string>('');

  readonly classroomInterrupted = input<boolean>(false);
  // ==============================================
  // THEORY PLAYBACK OUTPUTS
  // ==============================================

  readonly pauseRequested = output<void>();

  readonly resumeRequested = output<void>();

  readonly restartRequested = output<void>();

  readonly stopRequested = output<void>();

  // ==============================================
  // THEORY TEACHING SENTENCES
  // ==============================================

  readonly teachingSentences = computed(() => {
    const sentences = this.response()?.content.teachingSentences;

    if (!Array.isArray(sentences)) {
      return [];
    }

    return sentences
      .filter((sentence): sentence is string => typeof sentence === 'string')
      .map((sentence) => sentence.trim())
      .filter(Boolean);
  });

  readonly hasTeachingContent = computed(() => {
    return this.teachingSentences().length > 0;
  });

  readonly totalTeachingSentences = computed(() => {
    return this.teachingSentences().length;
  });

  readonly currentTeachingSentence = computed(() => {
    const index = this.activeSentenceIndex();

    return this.teachingSentences()[index] ?? '';
  });

  readonly theoryTeachingProgress = computed(() => {
    const total = this.totalTeachingSentences();

    if (total === 0) {
      return 0;
    }

    if (this.playbackState() === 'completed') {
      return 100;
    }

    const index = this.activeSentenceIndex();

    return Math.min(100, Math.max(0, Math.round(((index + 1) / total) * 100)));
  });

  readonly theorySentencePosition = computed(() => {
    return Math.min(this.totalTeachingSentences(), Math.max(0, this.activeSentenceIndex() + 1));
  });

  selectTab(tab: LessonTheoryTab): void {
    this.tab.set(tab);

    afterNextRender(
      () => {
        const container = this.readingArea()?.nativeElement;
        const content = this.tabContent()?.nativeElement;

        if (!container || !content) {
          return;
        }

        // Theory: return to the Learn with Ish card.
        if (tab === 'theory') {
          container.scrollTo({
            top: 0,
            behavior: 'smooth',
          });

          return;
        }
        const top =
          content.getBoundingClientRect().top -
          container.getBoundingClientRect().top +
          container.scrollTop -
          12;

        container.scrollTo({
          top: Math.max(0, top),
          behavior: 'smooth',
        });
      },
      {
        injector: this.injector,
      },
    );
  }

  readonly canStartTeaching = computed(() => {
    const state = this.playbackState();

    return (
      this.teachingEnabled() &&
      this.hasTeachingContent() &&
      (state === 'idle' || state === 'completed' || state === 'error')
    );
  });

  readonly theoryPlaybackLabel = computed(() => {
    switch (this.playbackState()) {
      case 'loading':
        return 'Preparing voice...';

      case 'teaching':
        return 'Ish is explaining';

      case 'paused':
        return 'Teaching paused';

      case 'completed':
        return 'Explanation completed';

      case 'error':
        return 'Voice playback unavailable';

      default:
        return 'Ready to teach';
    }
  });

  readonly theoryPlaybackIcon = computed(() => {
    switch (this.playbackState()) {
      case 'loading':
        return 'hourglass_top';

      case 'teaching':
        return 'graphic_eq';

      case 'paused':
        return 'pause_circle_outline';

      case 'completed':
        return 'check_circle_outline';

      case 'error':
        return 'error_outline';

      default:
        return 'record_voice_over';
    }
  });

  // ==============================================
  // TEACHING CONTROLS
  // ==============================================

  teach(): void {
    const result = this.response();

    if (!result || !this.canStartTeaching()) {
      return;
    }

    this.teachRequested.emit(result);
  }

  // OUTPUTS

  readonly closed = output<void>();

  readonly teachRequested = output<LessonTheoryResponse>();

  readonly saveRequested = output<LessonTheoryResponse>();

  // STATE

  readonly response = signal<LessonTheoryResponse | null>(null);

  readonly state = signal<LessonTheoryLoadingState>('idle');

  readonly errorMessage = signal('');

  readonly tab = signal<LessonTheoryTab>('theory');

  readonly expanded = signal(false);

  readonly revealed = signal<number[]>([]);

  readonly copyMessage = signal('');

  private readonly retryCount = signal(0);

  // NAVIGATION

  readonly tabs: {
    id: LessonTheoryTab;
    label: string;
    icon: string;
  }[] = [
    {
      id: 'theory',
      label: 'Theory',
      icon: 'menu_book',
    },
    {
      id: 'examples',
      label: 'Examples',
      icon: 'lightbulb',
    },
    {
      id: 'practice',
      label: 'Practice',
      icon: 'quiz',
    },
    {
      id: 'summary',
      label: 'Summary',
      icon: 'checklist',
    },
  ];

  // READING TIME

  readonly readingMinutes = computed(() => {
    const content = this.response()?.content;

    if (!content) {
      return 0;
    }

    const text = [
      content.introduction,
      content.theory,
      content.whyItMatters,
      content.howItWorks,
      content.realWorldAnalogy,
      ...content.examples.map((example) => example.explanation),
      ...content.commonMistakes,
      ...content.keyTakeaways,
    ].join(' ');

    return Math.max(1, Math.ceil(text.trim().split(/\s+/).length / 200));
  });

  // LOAD THEORY

  constructor() {
    effect((onCleanup) => {
      const lessonId = this.lessonId();
      const stepId = this.stepId();

      this.retryCount();

      this.response.set(null);
      this.tab.set('theory');
      this.revealed.set([]);
      this.copyMessage.set('');
      this.errorMessage.set('');
      this.state.set('loading');

      const subscription = this.api
        .getDetailedTheory(lessonId, stepId)
        .pipe(
          catchError((error: HttpErrorResponse) => {
            if (error.status !== 404) {
              return throwError(() => error);
            }

            this.state.set('generating');

            return this.api.generateDetailedTheory(lessonId, stepId);
          }),
        )
        .subscribe({
          next: (result) => {
            this.response.set(result);
            this.state.set('ready');
          },

          error: (error: HttpErrorResponse) => {
            this.errorMessage.set(this.resolveErrorMessage(error));

            this.state.set('error');
          },
        });

      onCleanup(() => subscription.unsubscribe());
    });
  }

  private resolveErrorMessage(error: HttpErrorResponse): string {
    switch (error.status) {
      case 401:
        return 'Please sign in again.';

      case 403:
      case 404:
        return 'This lesson theory is unavailable.';

      case 429:
        return 'Ish is busy. Please try again shortly.';

      default:
        return 'Unable to load detailed theory. Please try again.';
    }
  }

  retry(): void {
    this.retryCount.update((value) => value + 1);
  }

  // PRACTICE

  toggleAnswer(index: number): void {
    this.revealed.update((items) =>
      items.includes(index) ? items.filter((item) => item !== index) : [...items, index],
    );
  }

  // COPY CODE

  async copyCode(code: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(code);

      this.copyMessage.set('Code copied.');
    } catch {
      this.copyMessage.set('Unable to copy. Select the code manually.');
    }
  }

  pauseTeaching(): void {
    if (
      !this.teachingEnabled() ||
      (this.playbackState() !== 'teaching' && this.playbackState() !== 'loading')
    ) {
      return;
    }

    this.pauseRequested.emit();
  }

  resumeTeaching(): void {
    if (!this.teachingEnabled() || this.playbackState() !== 'paused') {
      return;
    }

    this.resumeRequested.emit();
  }

  restartTeaching(): void {
    if (!this.teachingEnabled() || !this.hasTeachingContent()) {
      return;
    }

    this.restartRequested.emit();
  }

  stopTeaching(): void {
    const state = this.playbackState();

    if (state !== 'loading' && state !== 'teaching' && state !== 'paused') {
      return;
    }

    this.stopRequested.emit();
  }

  // SAVE NOTES

  save(): void {
    const result = this.response();

    if (!result || this.saving()) {
      return;
    }

    this.saveRequested.emit(result);
  }
}
