import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { FormsModule } from '@angular/forms';
import { MarkdownRenderer } from '../../../../shared/components/markdown-renderer/markdown-renderer';
import { ChapterQuestion, ChapterLearning } from '../../../../core/services/chapter-learning';

@Component({
  selector: 'app-chapter-doubts',
  imports: [FormsModule, MatIconModule, MarkdownRenderer],
  templateUrl: './chapter-doubts.html',
  styleUrl: './chapter-doubts.scss',
})
export class ChapterDoubts {
  readonly chapterId = input.required<number>();

  private readonly chapterLearning = inject(ChapterLearning);

  readonly questions = signal<ChapterQuestion[]>([]);
  readonly loading = signal(false);
  readonly asking = signal(false);
  readonly error = signal('');
  readonly success = signal('');

  readonly expandedIds = signal<Set<number>>(new Set());

  readonly totalQuestions = computed(() => this.questions().length);

  readonly classroomCount = computed(
    () => this.questions().filter((question) => question.questionSource === 'CLASSROOM').length,
  );

  readonly libraryCount = computed(
    () => this.questions().filter((question) => question.questionSource === 'LIBRARY').length,
  );

  readonly answeredCount = computed(
    () => this.questions().filter((question) => !!question.answerText?.trim()).length,
  );

  question = '';

  private loadVersion = 0;

  constructor() {
    effect(() => {
      const chapterId = this.chapterId();
      void this.loadQuestions(chapterId);
    });
  }

  async loadQuestions(chapterId = this.chapterId()): Promise<void> {
    const version = ++this.loadVersion;

    this.loading.set(true);
    this.error.set('');
    this.success.set('');
    this.questions.set([]);
    this.expandedIds.set(new Set());

    try {
      const result = await this.chapterLearning.getQuestions(chapterId);

      if (version !== this.loadVersion) {
        return;
      }

      this.questions.set(this.sortNewestFirst(result));
    } catch (error) {
      if (version !== this.loadVersion) {
        return;
      }

      console.error('Failed to load chapter questions:', error);

      this.error.set('Unable to load your questions. Please try again.');
    } finally {
      if (version === this.loadVersion) {
        this.loading.set(false);
      }
    }
  }

  async askQuestion(): Promise<void> {
    const text = this.question.trim();

    if (!text || this.asking() || this.loading()) {
      return;
    }

    if (text.length > 4000) {
      this.error.set('Question must be 4000 characters or less.');
      return;
    }

    const chapterId = this.chapterId();

    this.asking.set(true);
    this.error.set('');
    this.success.set('');

    try {
      const saved = await this.chapterLearning.askQuestion(chapterId, text);

      // Do not add an answer to another chapter
      // if the user navigated while Ollama was responding.
      if (this.chapterId() !== chapterId) {
        return;
      }

      this.questions.update((current) =>
        this.sortNewestFirst([saved, ...current.filter((item) => item.id !== saved.id)]),
      );

      this.expandedIds.update((current) => {
        const next = new Set(current);
        next.add(saved.id);
        return next;
      });

      this.question = '';
      this.success.set('Your question was answered and saved.');
    } catch (error) {
      console.error('Failed to ask AI:', error);

      if (this.chapterId() === chapterId) {
        this.error.set(
          'AI could not answer your question. Check that Ollama and Spring Boot are running, then try again.',
        );
      }
    } finally {
      this.asking.set(false);
    }
  }

  toggleAnswer(id: number): void {
    this.expandedIds.update((current) => {
      const next = new Set(current);

      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }

      return next;
    });
  }

  isExpanded(id: number): boolean {
    return this.expandedIds().has(id);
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
      minute: '2-digit',
    });
  }

  private sortNewestFirst(items: ChapterQuestion[]): ChapterQuestion[] {
    return [...items].sort((a, b) => {
      const dateA = new Date(a.createdAt).getTime();
      const dateB = new Date(b.createdAt).getTime();

      return dateB - dateA || b.id - a.id;
    });
  }
}
