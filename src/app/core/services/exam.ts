import { environment } from '../../../environments/environment';

import {
  Injectable,
  inject,
  signal
} from '@angular/core';

import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import {
  Exam,
  ExamAnswer,
  ExamAttempt,
  ExamDraft,
  ExamQuestionResult,
  ExamSubject
} from '../models/exam';

import { MOCK_EXAMS } from '../data/mock-exams';

/* ============================================
   ORACLE EXAM SELECTION MODELS
   ============================================ */

export interface ExamLearningSubject {
  id: number;
  name: string;
  description: string | null;

  totalChapters: number;
  completedChapters: number;

  totalLessons: number;
  completedLessons: number;

  progressPercent: number;
}

export interface ExamLearningLesson {
  id: number;
  chapterId: number;

  title: string;
  description: string | null;

  lessonOrder: number;
  estimatedMinutes: number;

  started: boolean;
  completed: boolean;

  stepIndex: number | null;
}

export interface ExamLearningChapter {
  id: number;
  subjectId: number;

  title: string;
  description: string | null;

  chapterOrder: number;

  totalLessons: number;
  completedLessons: number;

  progressPercent: number;

  lessons: ExamLearningLesson[];
}

export interface ExamSubjectSelection {
  subject: ExamLearningSubject;
  chapters: ExamLearningChapter[];
}

/* ============================================
   EXAM SERVICE
   ============================================ */

@Injectable({
  providedIn: 'root'
})
export class ExamService {

  private readonly http = inject(HttpClient);

  private readonly apiUrl =
    `${environment.apiUrl}/exams`;

  private readonly storageKey =
    'tutor-ai-exam-attempts';

  private readonly adaptiveStorageKey =
    'tutor-ai-adaptive-exams';

  private readonly draftStoragePrefix =
    'tutor-ai-exam-draft-';

  /* ============================================
     EXISTING EXAM CATALOG
     ============================================ */

  private readonly exams: Exam[] = MOCK_EXAMS;

  private readonly adaptiveExams =
    new Map<number, Exam>();

  /* ============================================
     EXAM ATTEMPTS
     ============================================ */

  private readonly attemptsState =
    signal<ExamAttempt[]>(this.loadAttempts());

  readonly attempts =
    this.attemptsState.asReadonly();

  /* ============================================
     ORACLE LEARNING SUBJECTS
     ============================================ */

  private readonly learningSubjectsState =
    signal<ExamLearningSubject[]>([]);

  readonly learningSubjects =
    this.learningSubjectsState.asReadonly();

  private readonly learningSubjectsLoadingState =
    signal(false);

  readonly learningSubjectsLoading =
    this.learningSubjectsLoadingState.asReadonly();

  private readonly learningSubjectsErrorState =
    signal<string | null>(null);

  readonly learningSubjectsError =
    this.learningSubjectsErrorState.asReadonly();

  /* ============================================
     CONSTRUCTOR
     ============================================ */

  constructor() {
    this.restoreAdaptiveExams();
  }

  /* ============================================
     SPRING BOOT API
     ============================================ */

  async getLearningSubjects():
    Promise<ExamLearningSubject[]> {

    return firstValueFrom(
      this.http.get<ExamLearningSubject[]>(
        `${this.apiUrl}/subjects`
      )
    );
  }


/* ============================================
   STUDENT ENROLLED LEARNING SUBJECTS
   ============================================ */

async getEnrolledLearningSubjects():
  Promise<ExamLearningSubject[]> {

  return firstValueFrom(
    this.http.get<ExamLearningSubject[]>(
      `${this.apiUrl}/my-subjects`
    )
  );
}


  async loadLearningSubjects():
    Promise<ExamLearningSubject[]> {

    this.learningSubjectsLoadingState.set(true);
    this.learningSubjectsErrorState.set(null);

    try {

      const subjects =
        await this.getLearningSubjects();

      this.learningSubjectsState.set(subjects);

      return subjects;

    } catch (error) {

      console.error(
        'Failed to load learning subjects:',
        error
      );

      this.learningSubjectsErrorState.set(
        'Unable to load learning subjects.'
      );

      throw error;

    } finally {

      this.learningSubjectsLoadingState.set(false);

    }
  }

  async getSubjectSelection(
    subjectId: number
  ): Promise<ExamSubjectSelection> {

    if (
      !Number.isSafeInteger(subjectId) ||
      subjectId <= 0
    ) {
      throw new Error('Invalid subject ID.');
    }

    return firstValueFrom(
      this.http.get<ExamSubjectSelection>(
        `${this.apiUrl}/subjects/${subjectId}/selection`
      )
    );
  }

  /* ============================================
     EXISTING EXAM METHODS
     ============================================ */

  getExams(): Exam[] {
    return this.exams;
  }

  getExam(examId: number): Exam | undefined {

    return (
      this.adaptiveExams.get(examId) ??
      this.exams.find(
        exam => exam.id === examId
      )
    );
  }

  getChapterExams(chapterId: number): Exam[] {

    return this.exams.filter(
      exam =>
        exam.type === 'chapter' &&
        exam.chapterId === chapterId
    );
  }

  getSubjectExams(
    subject: ExamSubject
  ): Exam[] {

    return this.exams.filter(
      exam => exam.subject === subject
    );
  }

  getAttemptsForExam(
    examId: number
  ): ExamAttempt[] {

    return this.attemptsState().filter(
      attempt => attempt.examId === examId
    );
  }

  getBestScore(
    examId: number
  ): number | null {

    const attempts =
      this.getAttemptsForExam(examId);

    if (!attempts.length) {
      return null;
    }

    return Math.max(
      ...attempts.map(
        attempt => attempt.scorePercentage
      )
    );
  }

  /* ============================================
     SUBMIT EXISTING LOCAL EXAM
     ============================================ */

  submitExam(
    examId: number,
    answers: ExamAnswer[],
    startedAt: string
  ): ExamAttempt {

    const exam = this.getExam(examId);

    if (!exam) {
      throw new Error(
        `Exam ${examId} was not found.`
      );
    }

    const startDate = new Date(startedAt);

    if (Number.isNaN(startDate.getTime())) {
      throw new Error('Invalid exam start time.');
    }

    const answerMap =
      new Map<number, number | null>();

    for (const answer of answers) {

      if (answerMap.has(answer.questionId)) {
        throw new Error(
          'Duplicate answer for a question.'
        );
      }

      const question = exam.questions.find(
        item => item.id === answer.questionId
      );

      if (!question) {
        throw new Error(
          'Answer references an unknown question.'
        );
      }

      if (
        answer.selectedAnswerIndex !== null &&
        (
          !Number.isInteger(
            answer.selectedAnswerIndex
          ) ||
          answer.selectedAnswerIndex < 0 ||
          answer.selectedAnswerIndex >=
            question.options.length
        )
      ) {
        throw new Error(
          'Invalid answer option.'
        );
      }

      answerMap.set(
        answer.questionId,
        answer.selectedAnswerIndex
      );
    }

    const results: ExamQuestionResult[] =
      exam.questions.map(question => {

        const selectedAnswerIndex =
          answerMap.get(question.id) ?? null;

        return {
          questionId: question.id,
          question: question.question,
          topic: question.topic,
          difficulty: question.difficulty,
          options: [...question.options],
          selectedAnswerIndex,
          correctAnswerIndex:
            question.correctAnswerIndex,
          isCorrect:
            selectedAnswerIndex ===
            question.correctAnswerIndex,
          explanation: question.explanation
        };

      });

    const correctAnswers = results.filter(
      result => result.isCorrect
    ).length;

    const scorePercentage =
      exam.questions.length
        ? Math.round(
            (
              correctAnswers /
              exam.questions.length
            ) * 100
          )
        : 0;

    const submittedAt =
      new Date().toISOString();

    const timeTakenSeconds = Math.max(
      0,
      Math.floor(
        (
          new Date(submittedAt).getTime() -
          startDate.getTime()
        ) / 1000
      )
    );

    const attempt: ExamAttempt = {

      id: this.generateAttemptId(),

      examId: exam.id,
      examTitle: exam.title,
      subject: exam.subject,

      answers: results.map(result => ({
        questionId: result.questionId,
        selectedAnswerIndex:
          result.selectedAnswerIndex
      })),

      results,

      totalQuestions: exam.questions.length,
      correctAnswers,
      scorePercentage,

      passed:
        scorePercentage >=
        exam.passingPercentage,

      startedAt,
      submittedAt,
      timeTakenSeconds
    };

    this.attemptsState.update(previous => [
      attempt,
      ...previous
    ]);

    this.saveAttempts();
    this.clearDraft(examId);

    return attempt;
  }

  getAttempt(
    attemptId: string
  ): ExamAttempt | undefined {

    return this.attemptsState().find(
      attempt => attempt.id === attemptId
    );
  }

  /* ============================================
     ATTEMPT STORAGE
     ============================================ */

  private loadAttempts(): ExamAttempt[] {

    if (typeof localStorage === 'undefined') {
      return [];
    }

    try {

      const saved =
        localStorage.getItem(this.storageKey);

      if (!saved) {
        return [];
      }

      const parsed: unknown =
        JSON.parse(saved);

      return Array.isArray(parsed)
        ? parsed as ExamAttempt[]
        : [];

    } catch {
      return [];
    }
  }

  private saveAttempts(): void {

    if (typeof localStorage === 'undefined') {
      return;
    }

    try {

      localStorage.setItem(
        this.storageKey,
        JSON.stringify(
          this.attemptsState()
        )
      );

    } catch {
      // Keep attempts in memory if storage fails.
    }
  }

  private generateAttemptId(): string {

    if (
      typeof crypto !== 'undefined' &&
      typeof crypto.randomUUID === 'function'
    ) {
      return crypto.randomUUID();
    }

    return (
      Date.now().toString(36) +
      '-' +
      Math.random().toString(36).slice(2)
    );
  }

  /* ============================================
     ADAPTIVE EXAMS
     ============================================ */

  registerAdaptiveExam(exam: Exam): void {

    if (exam.type !== 'adaptive') {
      throw new Error(
        'Expected an adaptive exam.'
      );
    }

    this.adaptiveExams.set(
      exam.id,
      exam
    );

    this.saveAdaptiveExams();
  }

  private restoreAdaptiveExams(): void {

    const savedExams =
      this.loadAdaptiveExams();

    for (const exam of savedExams) {
      this.adaptiveExams.set(
        exam.id,
        exam
      );
    }
  }

  private loadAdaptiveExams(): Exam[] {

    if (typeof localStorage === 'undefined') {
      return [];
    }

    try {

      const raw = localStorage.getItem(
        this.adaptiveStorageKey
      );

      if (!raw) {
        return [];
      }

      const parsed: unknown =
        JSON.parse(raw);

      if (!Array.isArray(parsed)) {
        return [];
      }

      return parsed.filter(
        (exam): exam is Exam => {

          if (
            !exam ||
            typeof exam !== 'object'
          ) {
            return false;
          }

          const value =
            exam as Partial<Exam>;

          return (
            typeof value.id === 'number' &&
            Number.isSafeInteger(value.id) &&
            value.type === 'adaptive' &&
            typeof value.title === 'string' &&
            Array.isArray(value.questions) &&
            value.questions.length > 0 &&
            value.questions.every(question =>
              question &&
              Number.isSafeInteger(
                question.id
              ) &&
              typeof question.question ===
                'string' &&
              Array.isArray(
                question.options
              ) &&
              Number.isInteger(
                question.correctAnswerIndex
              ) &&
              question.correctAnswerIndex >= 0 &&
              question.correctAnswerIndex <
                question.options.length
            )
          );

        }
      );

    } catch {
      return [];
    }
  }

  private saveAdaptiveExams(): void {

    if (typeof localStorage === 'undefined') {
      return;
    }

    try {

      localStorage.setItem(
        this.adaptiveStorageKey,
        JSON.stringify([
          ...this.adaptiveExams.values()
        ])
      );

    } catch (error) {

      console.error(
        'Unable to save adaptive exams:',
        error
      );
    }
  }

  /* ============================================
     EXAM DRAFTS
     ============================================ */

  getDraft(examId: number): ExamDraft | null {

    if (typeof localStorage === 'undefined') {
      return null;
    }

    try {

      const saved = localStorage.getItem(
        `${this.draftStoragePrefix}${examId}`
      );

      if (!saved) {
        return null;
      }

      const parsed: unknown =
        JSON.parse(saved);

      if (
        !parsed ||
        typeof parsed !== 'object'
      ) {
        return null;
      }

      const draft =
        parsed as Partial<ExamDraft>;

      const exam =
        this.getExam(examId);

      if (
        !exam ||
        draft.examId !== examId ||
        typeof draft.startedAt !== 'string' ||
        typeof draft.deadlineAt !== 'string' ||
        !Number.isFinite(
          Date.parse(draft.startedAt)
        ) ||
        !Number.isFinite(
          Date.parse(draft.deadlineAt)
        ) ||
        Date.parse(draft.deadlineAt) <=
          Date.parse(draft.startedAt) ||
        !Array.isArray(draft.answers) ||
        !Number.isInteger(
          draft.currentQuestionIndex
        ) ||
        draft.currentQuestionIndex! < 0 ||
        draft.currentQuestionIndex! >=
          exam.questions.length
      ) {
        return null;
      }

      const seen = new Set<number>();

      for (const answer of draft.answers) {

        const question = exam.questions.find(
          item =>
            item.id === answer.questionId
        );

        if (
          !question ||
          seen.has(answer.questionId) ||
          (
            answer.selectedAnswerIndex !== null &&
            (
              !Number.isInteger(
                answer.selectedAnswerIndex
              ) ||
              answer.selectedAnswerIndex < 0 ||
              answer.selectedAnswerIndex >=
                question.options.length
            )
          )
        ) {
          return null;
        }

        seen.add(answer.questionId);
      }

      return draft as ExamDraft;

    } catch {
      return null;
    }
  }

  saveDraft(draft: ExamDraft): void {

    if (typeof localStorage === 'undefined') {
      return;
    }

    try {

      localStorage.setItem(
        `${this.draftStoragePrefix}${draft.examId}`,
        JSON.stringify(draft)
      );

    } catch {
      // Keep active exam working.
    }
  }

  clearDraft(examId: number): void {

    if (typeof localStorage === 'undefined') {
      return;
    }

    try {

      localStorage.removeItem(
        `${this.draftStoragePrefix}${examId}`
      );

    } catch {
      // Storage may be unavailable.
    }
  }
}
