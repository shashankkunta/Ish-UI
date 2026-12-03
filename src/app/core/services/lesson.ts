import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import {
  LessonVisualSpec
} from '../../features/ai-classroom/lesson-visual/lesson-visual';
import {
  normalizeGeneratedWhiteboardActions
} from './lesson-whiteboard-api';
import { LessonApiService } from './lesson-api';
import { SubjectService } from './subject';
import { ChapterService } from './chapter';

import {
  ProgressApiService,
  StudentProgressResponse,
  PlaybackCheckpoint,
  validPlaybackCheckpoint
} from './progress-api';

// ============================================
// LESSON MODELS
// ============================================

export interface LessonStep {
  id: number;
  stepOrder: number;
  title: string;
  explanation: string;
  example: string;
  visualSpec?: LessonVisualSpec | null;
}

export interface Lesson {
  id: number;
  subject: string;
  chapter: string;
  chapterId: number;
  title: string;
  steps: LessonStep[];
}

export interface LessonProgress {
  lessonId: number;
  stepIndex: number;
  completed: boolean;
  updatedAt: string;
  checkpoint?: PlaybackCheckpoint | null;
}

// ============================================
// LESSON SERVICE
// ============================================

@Injectable({
  providedIn: 'root'
})
export class LessonService {

  private readonly lessonApi =
    inject(LessonApiService);

  private readonly subjectApi =
    inject(SubjectService);

  private readonly chapterApi =
    inject(ChapterService);

  private readonly progressApi =
    inject(ProgressApiService);

  // ============================================
  // STATE
  // ============================================

  private readonly lessonsState =
    signal<Lesson[]>([]);

  private readonly progressState =
    signal<LessonProgress[]>([]);

  readonly lessons =
    this.lessonsState.asReadonly();

  readonly progressRecords =
    this.progressState.asReadonly();

  private initializationPromise:
    Promise<void> | null = null;

  private progressPromise:
    Promise<void> | null = null;

  private readonly saveQueues = new Map<number, Promise<void>>();
  private progressEpoch = 0;

  private readonly saveVersions =
    new Map<number, number>();

  private readonly lessonStepRequests =
    new Map<number, Promise<void>>();

  // ============================================
  // INITIALIZE LESSON CATALOG
  // ============================================

  initializeLessons(): Promise<void> {

    if (this.initializationPromise) {
      return this.initializationPromise;
    }

    this.initializationPromise =
      this.fetchLessons()
        .catch(error => {
          this.initializationPromise = null;
          throw error;
        });

    return this.initializationPromise;
  }

  // ============================================
  // FETCH LESSON CATALOG
  // ============================================

  private async fetchLessons(): Promise<void> {

    const [subjects, chapters, lessons] =
      await Promise.all([
        firstValueFrom(
          this.subjectApi.getSubjects()
        ),
        firstValueFrom(
          this.chapterApi.getAllChapters()
        ),
        firstValueFrom(
          this.lessonApi.getAllLessons()
        )
      ]);

    const subjectNames = new Map(
      subjects.map(subject => [
        subject.id,
        subject.name
      ])
    );

    const chapterDetails = new Map(
      chapters.map(chapter => [
        chapter.id,
        {
          title: chapter.title,
          subjectId: chapter.subjectId
        }
      ])
    );

    // Preserve previously loaded teaching steps.

    const existingLessons = new Map(
      this.lessonsState().map(lesson => [
        lesson.id,
        lesson
      ])
    );

    const mappedLessons: Lesson[] =
      lessons.map(lesson => {

        const chapter =
          chapterDetails.get(lesson.chapterId);

        return {
          id: lesson.id,

          subject: chapter
            ? subjectNames.get(
                chapter.subjectId
              ) ?? ''
            : '',

          chapter: chapter?.title ?? '',

          chapterId: lesson.chapterId,

          title: lesson.title,

          steps:
            existingLessons.get(
              lesson.id
            )?.steps ?? []
        };
      });

    this.lessonsState.set(mappedLessons);
  }

  // ============================================
  // LOAD PUBLISHED CLASSROOM STEPS
  // ============================================

  loadLessonSteps(
    lessonId: number
  ): Promise<void> {

    if (
      !Number.isSafeInteger(lessonId) ||
      lessonId <= 0
    ) {
      return Promise.reject(
        new Error('Invalid classroom lesson ID')
      );
    }

    // Prevent duplicate concurrent requests.

    const existingRequest =
      this.lessonStepRequests.get(lessonId);

    if (existingRequest) {
      return existingRequest;
    }

    const request =
      this.fetchLessonSteps(lessonId)
        .finally(() => {
          this.lessonStepRequests.delete(
            lessonId
          );
        });

    this.lessonStepRequests.set(
      lessonId,
      request
    );

    return request;
  }

  // ============================================
  // FETCH PUBLISHED TEACHING CONTENT
  // ============================================

  private async fetchLessonSteps(
    lessonId: number
  ): Promise<void> {

    await this.initializeLessons();

    let lesson = this.getLesson(lessonId);

    // Newly created custom-course lessons
    // may not exist in the cached catalog.

    if (!lesson) {

      console.log(
        `[LessonService] Lesson ${lessonId} ` +
        'not cached. Refreshing Oracle lessons...'
      );

      await this.refreshLessons();

      lesson = this.getLesson(lessonId);
    }

    if (!lesson) {
      throw new Error(
        `Lesson ${lessonId} not found ` +
        'in Oracle lesson catalog'
      );
    }

    // IMPORTANT:
    // Only retrieve published teaching content.
    // ClassroomPreparation manages generation.
    // Do not call generateLessonSteps() here.

    const response = await firstValueFrom(
      this.lessonApi.getLessonSteps(lessonId)
    );

    const steps: LessonStep[] =
      [...response]
        .sort(
          (a, b) =>
            a.stepOrder - b.stepOrder
        )
        .map(step => ({

          id: step.id,

          stepOrder: step.stepOrder,

          title: step.title,

          explanation: step.explanation,

          example: step.example ?? '',

          visualSpec: this.parseVisualSpec(
            (
              step as typeof step & {
                visualSpec?: unknown;
              }
            ).visualSpec
          )
        }));

    // An empty steps array is valid when
    // classroom preparation has not finished.

    this.lessonsState.update(lessons =>
      lessons.map(item =>
        item.id === lessonId
          ? {
              ...item,
              steps
            }
          : item
      )
    );

    if (steps.length === 0) {

      console.log(
        `[LessonService] Lesson ${lessonId} ` +
        'is awaiting classroom preparation.'
      );

    } else {

      console.log(
        `[LessonService] Loaded ${steps.length} ` +
        `published teaching steps for lesson ${lessonId}.`
      );
    }
  }

  // ============================================
  // CLASSROOM CONTENT AVAILABILITY
  // ============================================

  hasLessonSteps(
    lessonId: number
  ): boolean {

    const lesson = this.getLesson(lessonId);

    return (lesson?.steps.length ?? 0) > 0;
  }

  // ============================================
  // LOAD CLASSROOM AFTER PUBLICATION
  // ============================================

  async loadPublishedLesson(
    lessonId: number
  ): Promise<void> {

    await this.loadLessonSteps(lessonId);

    if (!this.hasLessonSteps(lessonId)) {

      throw new Error(
        `Published classroom ${lessonId} ` +
        'contains no teaching steps'
      );
    }
  }

  // ============================================
  // UNIVERSAL VISUAL SPECIFICATION PARSER
  // ============================================

  // ============================================
// PARSE AI-GENERATED VISUAL SPECIFICATION
// ============================================

private parseVisualSpec(

  value:
    LessonVisualSpec |
    string |
    null |
    undefined

): LessonVisualSpec | null {

  if (!value) {
    return null;
  }

  let parsed: unknown = value;

  // ==========================================
  // PARSE JSON STORED IN ORACLE
  // ==========================================

  if (typeof value === 'string') {

    try {

      parsed = JSON.parse(value);

    } catch (error) {

      console.warn(
        '[LessonService] Invalid visual JSON:',
        error
      );

      return null;
    }
  }

  // ==========================================
  // VALIDATE ROOT OBJECT
  // ==========================================

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    Array.isArray(parsed)
  ) {
    return null;
  }

  const raw =
    parsed as Record<string, unknown>;

  const type = raw['type'];

  if (typeof type !== 'string') {
    return null;
  }

  const supportedTypes = new Set<string>([

    'none',

    'diagram',

    'flowchart',

    'graph',

    'equation',

    'code',

    'image',

    'table',

    'chart',

    'timeline',

    'whiteboard'
  ]);

  if (!supportedTypes.has(type)) {

    console.warn(
      '[LessonService] Unsupported visual type:',
      type
    );

    return null;
  }

  // ==========================================
  // WHITEBOARD NORMALIZATION
  // ==========================================

  if (type === 'whiteboard') {

    const actions =
      normalizeGeneratedWhiteboardActions(
        raw['actions']
      );

    if (!actions.length) {

      console.warn(
        '[LessonService] Whiteboard has no valid actions.'
      );

      return null;
    }

    const visual: LessonVisualSpec = {

      type: 'whiteboard',

      title:
        typeof raw['title'] === 'string'
          ? raw['title']
          : undefined,

      description:
        typeof raw['description'] === 'string'
          ? raw['description']
          : undefined,

      actions
    };

    // Preserve generated teaching events when
    // available. Playback alignment is handled
    // by the parent classroom.

    if (Array.isArray(raw['teachingEvents'])) {

      visual.teachingEvents =
        raw['teachingEvents'].filter(event =>

          event !== null &&

          typeof event === 'object' &&

          Number.isInteger(event.sentenceIndex) &&

          event.sentenceIndex >= 0 &&

          typeof event.narration === 'string' &&

          event.narration.trim().length > 0
        );
    }

    console.log(
      '[LessonService] Generated whiteboard loaded:',
      {
        title: visual.title,
        actionCount: actions.length
      }
    );

    return visual;
  }

  // ==========================================
  // EXISTING VISUAL TYPES
  // ==========================================

  return parsed as LessonVisualSpec;
}

  // ============================================
  // OBJECT VALIDATION
  // ============================================

  private isRecord(
    value: unknown
  ): value is Record<string, unknown> {

    return (
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value)
    );
  }

  // ============================================
  // REFRESH LESSON CATALOG
  // ============================================

  async refreshLessons(): Promise<void> {

    await this.initializeLessons();

    await this.fetchLessons();
  }

  // ============================================
  // INITIALIZE STUDENT PROGRESS
  // ============================================

  initializeProgress(): Promise<void> {

    if (this.progressPromise) {
      return this.progressPromise;
    }

    this.progressPromise =
      this.fetchProgress()
        .catch(error => {
          this.progressPromise = null;
          throw error;
        });

    return this.progressPromise;
  }

  // ============================================
  // FETCH STUDENT PROGRESS FROM ORACLE
  // ============================================

  private async fetchProgress(): Promise<void> {

    const response = await firstValueFrom(
      this.progressApi.getMyProgress()
    );

    const records = response.map(record =>
      this.mapProgress(record)
    );

    this.progressState.set(records);
  }

  // ============================================
  // RESET STUDENT PROGRESS STATE
  // ============================================

  resetProgress(): void {

    this.progressPromise = null;

    this.progressState.set([]);

    this.progressEpoch++;
    this.saveVersions.clear();
    this.saveQueues.clear();
  }

  // ============================================
  // GET LESSON
  // ============================================

  getLesson(
    id: number
  ): Lesson | null {

    return this.lessonsState().find(
      lesson => lesson.id === id
    ) ?? null;
  }

  // ============================================
  // GET LESSON PROGRESS
  // ============================================

  getProgress(
    lessonId: number
  ): LessonProgress | null {

    return this.progressState().find(
      progress =>
        progress.lessonId === lessonId
    ) ?? null;
  }

  // ============================================
  // CALCULATE LEARNING PROGRESS
  // ============================================

  getProgressPercentage(
    lessonId: number
  ): number {

    const progress =
      this.getProgress(lessonId);

    if (!progress) {
      return 0;
    }

    if (progress.completed) {
      return 100;
    }

    const lesson = this.getLesson(lessonId);

    if (!lesson || lesson.steps.length === 0) {
      return 0;
    }

    return Math.round(
      (
        progress.stepIndex /
        lesson.steps.length
      ) * 100
    );
  }

  // ============================================
  // SAVE LEARNING PROGRESS
  // ============================================

  saveProgress(
    lessonId: number,
    stepIndex: number,
    checkpoint?: PlaybackCheckpoint
  ): void {

    const lesson = this.getLesson(lessonId);

    if (!lesson || lesson.steps.length === 0) {
      return;
    }

    const safeIndex = Math.max(
      0,
      Math.min(
        stepIndex,
        lesson.steps.length - 1
      )
    );

    const previous =
      this.getProgress(lessonId);

    this.persistProgress({
      lessonId,
      stepIndex: safeIndex,
      completed: previous?.completed ?? false,
      checkpoint: validPlaybackCheckpoint(checkpoint) ? checkpoint : null,
      updatedAt: new Date().toISOString()
    });
  }

  // ============================================
  // COMPLETE LESSON
  // ============================================

  completeLesson(
    lessonId: number
  ): void {

    const lesson = this.getLesson(lessonId);

    if (!lesson || lesson.steps.length === 0) {
      return;
    }

    this.persistProgress({
      lessonId,
      stepIndex: lesson.steps.length - 1,
      completed: true,
      updatedAt: new Date().toISOString()
    });
  }

  // ============================================
  // RESTART LESSON
  // ============================================

  restartLesson(
    lessonId: number
  ): void {

    const lesson = this.getLesson(lessonId);

    if (!lesson || lesson.steps.length === 0) {
      return;
    }

    this.persistProgress({
      lessonId,
      stepIndex: 0,
      completed: false,
      updatedAt: new Date().toISOString()
    });
  }

  // ============================================
  // PERSIST PROGRESS TO SPRING BOOT
  // ============================================

  private persistProgress(
    record: LessonProgress
  ): void {

    const previous =
      this.getProgress(record.lessonId);

    const version =
      (
        this.saveVersions.get(
          record.lessonId
        ) ?? 0
      ) + 1;

    this.saveVersions.set(
      record.lessonId,
      version
    );

    // Update the interface immediately.

    this.upsertProgress(record);

    // Persist progress to Spring Boot / Oracle.

    const epoch = this.progressEpoch;
    const pending = (this.saveQueues.get(record.lessonId) ?? Promise.resolve()).then(async () => {
      if (epoch !== this.progressEpoch) return;
      await firstValueFrom(
      this.progressApi.saveProgress(
        record.lessonId,
        {
          stepIndex: record.stepIndex,
          completed: record.completed,
          checkpoint: record.checkpoint ?? null
        }
      )
    )
      .then(saved => {

        // Ignore older save responses.

        if (
          epoch !== this.progressEpoch || this.saveVersions.get(
            record.lessonId
          ) !== version
        ) {
          return;
        }

        this.upsertProgress(
          this.mapProgress(saved)
        );
      })

      .catch(error => {

        console.error(
          `Failed to save progress for lesson ` +
          `${record.lessonId}`,
          error
        );

        if (
          epoch !== this.progressEpoch || this.saveVersions.get(
            record.lessonId
          ) !== version
        ) {
          return;
        }

        // Restore previous UI state if saving fails.

        this.progressState.update(records => {

          const remaining = records.filter(
            item =>
              item.lessonId !== record.lessonId
          );

          return previous
            ? [
                ...remaining,
                previous
              ]
            : remaining;
        });
      });
    });
    this.saveQueues.set(record.lessonId, pending);
    void pending.finally(() => {
      if (this.saveQueues.get(record.lessonId) === pending) this.saveQueues.delete(record.lessonId);
    });
  }

  // ============================================
  // UPDATE LOCAL PROGRESS STATE
  // ============================================

  private upsertProgress(
    record: LessonProgress
  ): void {

    this.progressState.update(records => [
      ...records.filter(
        existing =>
          existing.lessonId !== record.lessonId
      ),
      record
    ]);
  }

  // ============================================
  // MAP BACKEND PROGRESS RESPONSE
  // ============================================

  private mapProgress(
    record: StudentProgressResponse
  ): LessonProgress {

    return {
      lessonId: record.lessonId,
      stepIndex: record.stepIndex,
      completed: record.completed,
      checkpoint: validPlaybackCheckpoint(record.checkpoint) ? record.checkpoint : null,
      updatedAt: record.updatedAt
    };
  }

  // ============================================
  // REFRESH STUDENT PROGRESS
  // ============================================

  refreshProgress(): Promise<void> {

    this.progressPromise = null;

    return this.initializeProgress();
  }
}
