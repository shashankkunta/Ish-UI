import { environment } from '../../../environments/environment';

import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

export type QuestionSource =
  | 'CLASSROOM'
  | 'LIBRARY'
  | 'GEMINI_LIVE';

export interface ChapterNote {
  id: number;
  chapterId: number;
  title: string;
  content: string;
  updatedAt: string;
}

export interface ChapterDoubt {
  id: number;
  chapterId: number;
  question: string;
  explanation: string;
  resolved: boolean;
}

export interface ChapterQuestion {
  id: number;
  chapterId: number;
  lessonId: number | null;
  stepIndex: number | null;
  questionText: string;
  answerText: string | null;
  answerSource: string;
  questionSource: QuestionSource;
  createdAt: string;
}


export interface ChapterActivity {
  id: number;
  chapterId: number;
  type: 'lesson' | 'note' | 'doubt' | 'exam';
  title: string;
  description: string;
  date: string;
}

export type ChapterTimelineEventType =
  | 'LESSON_STARTED'
  | 'LESSON_PROGRESS'
  | 'LESSON_COMPLETED'
  | 'NOTE_UPDATED'
  | 'QUESTION_ASKED';

export interface ChapterTimelineEvent {
  id: string;
  chapterId: number;
  lessonId: number | null;
  type: ChapterTimelineEventType;
  title: string;
  description: string;
  source: string;
  occurredAt: string;
}

@Injectable({
  providedIn: 'root'
})
export class ChapterLearning {
  private readonly http = inject(HttpClient);

  private readonly apiUrl = `${environment.apiUrl}/chapter-learning`;

  private readonly notesState = signal<ChapterNote[]>([]);
  private readonly doubtsState = signal<ChapterDoubt[]>([]);
  private readonly activitiesState = signal<ChapterActivity[]>([]);

  readonly notes = this.notesState.asReadonly();
  readonly doubts = this.doubtsState.asReadonly();
  readonly activities = this.activitiesState.asReadonly();

  // Prevent a stale chapter request from overwriting newer data.
  private readonly notesRequestVersions = new Map<number, number>();

  private nextNotesRequestVersion(chapterId: number): number {
    const version =
      (this.notesRequestVersions.get(chapterId) ?? 0) + 1;

    this.notesRequestVersions.set(chapterId, version);
    return version;
  }

  async loadNotes(chapterId: number): Promise<void> {
    const version = this.nextNotesRequestVersion(chapterId);

    const notes = await firstValueFrom(
      this.http.get<ChapterNote[]>(
        `${this.apiUrl}/chapters/${chapterId}/notes`
      )
    );

    if (this.notesRequestVersions.get(chapterId) !== version) {
      return;
    }

    this.notesState.update(current => [
      ...current.filter(note => note.chapterId !== chapterId),
      ...notes
    ]);
  }

  async addNote(
    chapterId: number,
    title: string,
    content: string
  ): Promise<ChapterNote> {
    this.nextNotesRequestVersion(chapterId);

    const note = await firstValueFrom(
      this.http.post<ChapterNote>(
        `${this.apiUrl}/chapters/${chapterId}/notes`,
        { title, content }
      )
    );

    this.notesState.update(notes => [
      note,
      ...notes.filter(existing => existing.id !== note.id)
    ]);

    return note;
  }

  async updateNote(
    id: number,
    title: string,
    content: string
  ): Promise<ChapterNote> {
    const existing = this.notesState().find(note => note.id === id);

    if (existing) {
      this.nextNotesRequestVersion(existing.chapterId);
    }

    const updated = await firstValueFrom(
      this.http.put<ChapterNote>(
        `${this.apiUrl}/notes/${id}`,
        { title, content }
      )
    );

    this.notesState.update(notes =>
      notes.map(note =>
        note.id === id ? updated : note
      )
    );

    return updated;
  }

  async deleteNote(id: number): Promise<void> {
    const existing = this.notesState().find(note => note.id === id);

    if (existing) {
      this.nextNotesRequestVersion(existing.chapterId);
    }

    await firstValueFrom(
      this.http.delete<void>(`${this.apiUrl}/notes/${id}`)
    );

    this.notesState.update(notes =>
      notes.filter(note => note.id !== id)
    );
  }

  // Existing Doubts functionality is preserved.
  // It is still in memory until we implement its backend.

  private nextId(): number {
    return Date.now() + Math.floor(Math.random() * 100000);
  }

  addDoubt(chapterId: number, question: string): void {
    const doubt: ChapterDoubt = {
      id: this.nextId(),
      chapterId,
      question,
      explanation: '',
      resolved: false
    };

    this.doubtsState.update(doubts => [
      ...doubts,
      doubt
    ]);

    this.addActivity(
      chapterId,
      'doubt',
      'Doubt saved',
      question
    );
  }

  toggleDoubt(id: number): void {
    this.doubtsState.update(doubts =>
      doubts.map(doubt =>
        doubt.id === id
          ? { ...doubt, resolved: !doubt.resolved }
          : doubt
      )
    );
  }

  // Existing Timeline functionality is preserved.
  // Only in-memory doubt events are currently recorded.

  private addActivity(
    chapterId: number,
    type: ChapterActivity['type'],
    title: string,
    description: string
  ): void {
    const activity: ChapterActivity = {
      id: this.nextId(),
      chapterId,
      type,
      title,
      description,
      date: new Date().toLocaleDateString()
    };

    this.activitiesState.update(activities => [
      ...activities,
      activity
    ]);
  }

  // Call when the authenticated user logs out or changes.
  clear(): void {
    this.notesState.set([]);
    this.doubtsState.set([]);
    this.activitiesState.set([]);
    this.notesRequestVersions.clear();
  }

  getQuestions(chapterId: number): Promise<ChapterQuestion[]> {
    return firstValueFrom(
      this.http.get<ChapterQuestion[]>(
        `${this.apiUrl}/chapters/${chapterId}/questions`
      )
    );
  }

  askQuestion(
    chapterId: number,
    question: string
  ): Promise<ChapterQuestion> {
    return firstValueFrom(
      this.http.post<ChapterQuestion>(
        `${this.apiUrl}/chapters/${chapterId}/questions`,
        { question }
      )
    );
  }

   getTimeline(chapterId: number): Promise<ChapterTimelineEvent[]> {
    return firstValueFrom(
      this.http.get<ChapterTimelineEvent[]>(
        `${this.apiUrl}/chapters/${chapterId}/timeline`
      )
    );
  }
}
