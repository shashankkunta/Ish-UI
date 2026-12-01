
import {
  Component,
  computed,
  effect,
  inject,
  input,
  signal
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ChapterLearning } from '../../../../core/services/chapter-learning';

@Component({
  selector: 'app-chapter-notes',
  imports: [FormsModule],
  templateUrl: './chapter-notes.html',
  styleUrl: './chapter-notes.scss'
})
export class ChapterNotes {
  readonly chapterId = input.required<number>();
  readonly learning = inject(ChapterLearning);

  readonly notes = computed(() =>
    this.learning.notes().filter(
      note => note.chapterId === this.chapterId()
    )
  );

  readonly editingId = signal<number | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly deletingId = signal<number | null>(null);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  title = '';
  content = '';

  private loadVersion = 0;

  constructor() {
    effect(() => {
      const chapterId = this.chapterId();

      this.resetForm();
      this.errorMessage.set('');
      this.successMessage.set('');

      void this.loadNotes(chapterId);
    });
  }

  async loadNotes(chapterId = this.chapterId()): Promise<void> {
    const version = ++this.loadVersion;

    this.loading.set(true);
    this.errorMessage.set('');

    try {
      await this.learning.loadNotes(chapterId);
    } catch (error) {
      console.error('Unable to load chapter notes', error);

      if (version === this.loadVersion) {
        this.errorMessage.set(
          'Unable to load notes. Please try again.'
        );
      }
    } finally {
      if (version === this.loadVersion) {
        this.loading.set(false);
      }
    }
  }

  editNote(id: number): void {
    const note = this.notes().find(item => item.id === id);

    if (!note || this.saving()) {
      return;
    }

    this.editingId.set(id);
    this.title = note.title;
    this.content = note.content;

    this.errorMessage.set('');
    this.successMessage.set('');
  }

  resetForm(): void {
    this.editingId.set(null);
    this.title = '';
    this.content = '';
  }

  async saveNote(): Promise<void> {
    if (this.saving()) {
      return;
    }

    const title = this.title.trim();
    const content = this.content.trim();

    if (!title || !content) {
      return;
    }

    const editingId = this.editingId();
    const chapterId = this.chapterId();

    this.saving.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    try {
      if (editingId !== null) {
        await this.learning.updateNote(
          editingId,
          title,
          content
        );

        this.successMessage.set('Note updated successfully.');
      } else {
        await this.learning.addNote(
          chapterId,
          title,
          content
        );

        this.successMessage.set('Note saved successfully.');
      }

      // Avoid resetting a form belonging to another chapter.
      if (this.chapterId() === chapterId) {
        this.resetForm();
      }
    } catch (error) {
      console.error('Unable to save note', error);

      this.errorMessage.set(
        'Unable to save your note. Your text has been kept.'
      );
    } finally {
      this.saving.set(false);
    }
  }

  async deleteNote(id: number): Promise<void> {
    if (this.deletingId() !== null || this.saving()) {
      return;
    }

    const confirmed = window.confirm(
      'Are you sure you want to delete this note?'
    );

    if (!confirmed) {
      return;
    }

    this.deletingId.set(id);
    this.errorMessage.set('');
    this.successMessage.set('');

    try {
      await this.learning.deleteNote(id);

      if (this.editingId() === id) {
        this.resetForm();
      }

      this.successMessage.set('Note deleted successfully.');
    } catch (error) {
      console.error('Unable to delete note', error);

      this.errorMessage.set(
        'Unable to delete the note. Please try again.'
      );
    } finally {
      this.deletingId.set(null);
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

    return date.toLocaleString();
  }
}
