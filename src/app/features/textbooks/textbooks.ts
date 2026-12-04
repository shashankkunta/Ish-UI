import { Component, DestroyRef, inject, signal, computed, OnInit } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { environment } from '../../../environments/environment';

interface ReadingProgress {
  lastReadPage: number;
  completedChapterIds: number[];
}
interface Chapter {
  id: number;
  title: string;
  startPage: number;
  endPage: number;
  detectionSource: string;
}
interface Book {
  id: number;
  title: string;
  author: string | null;
  fileSize: number;
  pageCount: number;
  status: string;
  createdAt: string;
  processedPages: number;
  textPages: number;
}
@Component({
  selector: 'app-textbooks',
  imports: [RouterLink, FormsModule],
  templateUrl: './textbooks.html',
  styleUrl: './textbooks.scss',
})
export class Textbooks implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly url = `${environment.apiUrl}/textbooks`;
  readonly books = signal<Book[]>([]);
  readonly busy = signal(false);
  readonly loaded = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly progress = signal<number | null>(null);
  readonly storage = computed(() => this.books().reduce((sum, b) => sum + b.fileSize, 0));
  readonly mib = 1048576;
  title = '';
  author = '';
  file: File | null = null;
  editId: number | null = null;
  editTitle = '';
  editAuthor = '';
  deleteId: number | null = null;
  chapterBook: number | null = null;
  readonly chapters = signal<Chapter[]>([]);
  chapterId: number | null = null;
  chapterTitle = '';
  chapterStart = 1;
  chapterEnd = 1;
  chapterDelete: number | null = null;
  openChapters(book: Book): void {
    if (this.busy()) return;
    this.chapterBook = book.id;
    this.chapters.set([]);
    this.resetChapter();
    this.chapterRequest(this.http.get<Chapter[]>(`${this.url}/${book.id}/chapters`));
  }
  private chapterRequest(request: import('rxjs').Observable<Chapter[]>): void {
    this.begin();
    request
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: (rows) => {
          this.chapters.set(rows);
          this.resetChapter();
          if (this.chapterBook !== null) this.refreshReading(this.chapterBook);
        },
        error: (e) => this.fail(e),
      });
  }
  resetChapter(): void {
    this.chapterId = null;
    this.chapterTitle = '';
    this.chapterStart = 1;
    this.chapterEnd = 1;
    this.chapterDelete = null;
  }
  detectChapters(): void {
    if (this.busy() || this.chapterBook === null) return;
    this.chapterRequest(
      this.http.post<Chapter[]>(`${this.url}/${this.chapterBook}/chapters/detect`, {}),
    );
  }
  editChapter(c: Chapter): void {
    this.chapterId = c.id;
    this.chapterTitle = c.title;
    this.chapterStart = c.startPage;
    this.chapterEnd = c.endPage;
    this.chapterDelete = null;
  }
  saveChapter(): void {
    if (this.busy() || this.chapterBook === null || !this.chapterTitle.trim()) return;
    const url = `${this.url}/${this.chapterBook}/chapters`,
      body = {
        title: this.chapterTitle.trim(),
        startPage: this.chapterStart,
        endPage: this.chapterEnd,
      };
    this.chapterRequest(
      this.chapterId === null
        ? this.http.post<Chapter[]>(url, body)
        : this.http.patch<Chapter[]>(`${url}/${this.chapterId}`, body),
    );
  }
  removeChapter(c: Chapter): void {
    if (this.busy() || this.chapterBook === null || this.chapterDelete !== c.id) return;
    this.chapterRequest(
      this.http.delete<Chapter[]>(`${this.url}/${this.chapterBook}/chapters/${c.id}`),
    );
  }
  readonly readingProgress = signal<Record<number, ReadingProgress>>({});
  private remember(id: number, p: ReadingProgress): void {
    this.readingProgress.update((old) => ({ ...old, [id]: p }));
  }
  refreshReading(id: number): void {
    this.http
      .get<ReadingProgress>(`${this.url}/${id}/progress`)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({ next: (p) => this.remember(id, p), error: (e) => this.fail(e) });
  }
  saveReading(): void {
    const b = this.readerBook();
    if (!b || this.busy()) return;
    this.begin();
    this.http
      .put<ReadingProgress>(`${this.url}/${b.id}/progress`, { page: this.readerPage() })
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: (p) => {
          this.remember(b.id, p);
          this.notice.set('Reading position saved.');
        },
        error: (e) => this.fail(e),
      });
  }
  toggleCompleted(id: number, c: Chapter): void {
    if (this.busy()) return;
    this.begin();
    this.http
      .put<ReadingProgress>(`${this.url}/${id}/progress/chapters/${c.id}`, {
        completed: !this.readingProgress()[id]?.completedChapterIds.includes(c.id),
      })
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({ next: (p) => this.remember(id, p), error: (e) => this.fail(e) });
  }
  readonly readerBook = signal<Book | null>(null);
  readonly readerPage = signal(1);
  readonly readerUrl = signal<string | null>(null);
  openReader(book: Book, page = 1): void {
    if (this.busy()) return;
    this.closeReader();
    this.begin();
    this.http
      .get(`${this.url}/${book.id}/pdf`, { responseType: 'blob' })
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: (blob) => {
          this.readerUrl.set(URL.createObjectURL(new Blob([blob], { type: 'application/pdf' })));
          this.readerBook.set(book);
          this.setReaderPage(page);
        },
        error: (e) => this.fail(e),
      });
  }
  setReaderPage(value: number): void {
    const book = this.readerBook();
    if (!book || !Number.isFinite(value)) return;
    this.readerPage.set(Math.max(1, Math.min(book.pageCount, Math.trunc(value))));
  }
  closeReader(): void {
    const url = this.readerUrl();
    if (url) URL.revokeObjectURL(url);
    this.readerUrl.set(null);
    this.readerBook.set(null);
  }
  ngOnInit(): void {
    this.destroy.onDestroy(() => this.closeReader());
    this.load();
    const timer = setInterval(() => {
      if (
        !this.busy() &&
        this.books().some((b) => b.status === 'UPLOADED' || b.status === 'PROCESSING')
      ) {
        this.http
          .get<Book[]>(this.url)
          .pipe(takeUntilDestroyed(this.destroy))
          .subscribe({
            next: (books) => {
              if (!this.busy()) this.books.set(books);
            },
            error: () => {},
          });
      }
    }, 5000);
    this.destroy.onDestroy(() => clearInterval(timer));
  }
  retry(book: Book): void {
    if (this.busy() || book.status !== 'FAILED') return;
    this.begin();
    this.http
      .post<Book>(`${this.url}/${book.id}/retry`, {})
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: (b) => this.books.update((list) => list.map((x) => (x.id === b.id ? b : x))),
        error: (e) => this.fail(e),
      });
  }
  private fail(e: HttpErrorResponse): void {
    this.error.set(
      typeof e.error?.message === 'string'
        ? e.error.message
        : `Request failed (${e.status || 'network error'}). Please try again.`,
    );
  }
  private begin(): void {
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
  }
  load(): void {
    if (this.busy()) return;
    this.begin();
    this.http
      .get<Book[]>(this.url)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: (books) => {
          this.books.set(books);
          this.loaded.set(true);
          books.forEach((b) => this.refreshReading(b.id));
        },
        error: (e) => this.fail(e),
      });
  }
  choose(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.file = null;
    this.error.set('');
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') || file.size < 1 || file.size > 50 * this.mib) {
      this.error.set('Choose a PDF between 1 byte and 50 MiB.');
      input.value = '';
      return;
    }
    this.file = file;
    if (!this.title.trim()) this.title = file.name.replace(/\.pdf$/i, '').slice(0, 200);
  }
  upload(input: HTMLInputElement): void {
    if (this.busy() || !this.file || !this.title.trim() || !this.loaded()) return;
    if (this.books().length >= 10 || this.storage() + this.file.size > 250 * this.mib) {
      this.error.set('Textbook storage limit reached.');
      return;
    }
    const data = new FormData();
    data.append('file', this.file);
    data.append('title', this.title.trim());
    data.append('author', this.author.trim());
    this.begin();
    this.progress.set(0);
    this.http
      .post<Book>(this.url, data, { observe: 'events', reportProgress: true })
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => {
          this.busy.set(false);
          this.progress.set(null);
        }),
      )
      .subscribe({
        next: (event) => {
          if (event.type === HttpEventType.UploadProgress && event.total)
            this.progress.set(Math.min(100, Math.round((event.loaded / event.total) * 100)));
          if (event.type === HttpEventType.Response && event.body) {
            const book = event.body;
            this.books.update((b) => [book, ...b.filter((x) => x.id !== book.id)]);
            this.file = null;
            this.title = '';
            this.author = '';
            input.value = '';
            this.notice.set('Textbook uploaded.');
          }
        },
        error: (e) => this.fail(e),
      });
  }
  startEdit(book: Book): void {
    this.editId = book.id;
    this.editTitle = book.title;
    this.editAuthor = book.author ?? '';
    this.deleteId = null;
  }
  save(): void {
    if (this.busy() || this.editId === null || !this.editTitle.trim()) return;
    this.begin();
    this.http
      .patch<Book>(`${this.url}/${this.editId}`, {
        title: this.editTitle.trim(),
        author: this.editAuthor.trim(),
      })
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: (book) => {
          this.books.update((b) => b.map((x) => (x.id === book.id ? book : x)));
          this.editId = null;
          this.notice.set('Textbook updated.');
        },
        error: (e) => this.fail(e),
      });
  }
  remove(id: number): void {
    if (this.busy() || this.deleteId !== id) return;
    this.begin();
    this.http
      .delete<void>(`${this.url}/${id}`)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: () => {
          this.books.update((b) => b.filter((x) => x.id !== id));
          this.deleteId = null;
          if (this.readerBook()?.id === id) this.closeReader();
          if (this.chapterBook === id) {
            this.chapterBook = null;
            this.chapters.set([]);
          }
          this.notice.set('Textbook deleted.');
        },
        error: (e) => this.fail(e),
      });
  }
  download(book: Book): void {
    if (this.busy()) return;
    this.begin();
    this.http
      .get(`${this.url}/${book.id}/pdf`, { responseType: 'blob' })
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `textbook-${book.id}.pdf`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 30000);
        },
        error: (e) => this.fail(e),
      });
  }
  size(bytes: number): string {
    return (bytes / this.mib).toFixed(1) + ' MiB';
  }
}
