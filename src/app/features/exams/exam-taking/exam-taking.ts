import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ExamService } from '../../../core/services/exam';
import { BackendExamService } from '../../../core/services/backend-exam-service';
import { Exam, ExamAnswer, ExamDraft } from '../../../core/models/exam';
import { BackendExamDetails } from '../../../core/models/backend-exam';
import { BackButton } from '../../../shared/components/back-button/back-button';

type DisplayQuestion = {
  id: number;
  question: string;
  options: string[];
  difficulty: string;
  topic?: string | null;
};

type DisplayExam = {
  id: number;
  title: string;
  subject: string;
  type: string;
  questions: DisplayQuestion[];
};

@Component({
  selector: 'app-exam-taking',
  standalone: true,
  imports: [RouterLink, BackButton],
  templateUrl: './exam-taking.html',
  styleUrl: './exam-taking.scss',
})
export class ExamTaking implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly examService = inject(ExamService);
  private readonly backendExamService = inject(BackendExamService);

  readonly isBackendExam = this.route.snapshot.paramMap.has('attemptId');
  readonly examId = Number(
    this.route.snapshot.paramMap.get(this.isBackendExam ? 'attemptId' : 'examId'),
  );

  readonly exam = signal<DisplayExam | null>(null);
  readonly loading = signal(this.isBackendExam);
  readonly error = signal('');
  readonly submitting = signal(false);
  readonly submitted = signal(false);
  readonly expired = signal(false);
  readonly showSubmitConfirmation = signal(false);
  readonly currentQuestionIndex = signal(0);
  readonly answers = signal<Record<number, number>>({});
  readonly remainingSeconds = signal(0);

  private legacyExam: Exam | undefined;
  private backendExam: BackendExamDetails | null = null;
  private startedAt = new Date().toISOString();
  private deadline = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private destroyed = false;
  private readonly storageKey = `tutorai:backend-exam-draft:${this.examId}`;

  readonly totalQuestions = computed(() => this.exam()?.questions.length ?? 0);
  readonly currentQuestion = computed(() => this.exam()?.questions[this.currentQuestionIndex()]);
  readonly answeredCount = computed(
    () => this.exam()?.questions.filter((q) => this.answers()[q.id] !== undefined).length ?? 0,
  );
  readonly progressPercentage = computed(() =>
    this.totalQuestions() ? Math.round((this.answeredCount() / this.totalQuestions()) * 100) : 0,
  );
  readonly formattedTime = computed(() => {
    const remaining = this.remainingSeconds();
    return `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;
  });
  readonly isTimeLow = computed(() => this.remainingSeconds() <= 60);
  readonly locked = computed(() => this.submitting() || this.submitted() || this.expired());

  private readonly beforeUnloadHandler = (event: BeforeUnloadEvent): void => {
    if (!this.submitted()) {
      this.saveCurrentDraft();
      event.preventDefault();
    }
  };

  private readonly visibilityHandler = (): void => {
    if (document.visibilityState === 'visible') this.updateTimer();
  };

  async ngOnInit(): Promise<void> {
    if (!Number.isSafeInteger(this.examId) || this.examId <= 0) {
      this.loading.set(false);
      this.error.set('Invalid exam ID.');
      return;
    }

    if (this.isBackendExam) {
      await this.loadBackendExam();
    } else {
      this.loadLegacyExam();
    }

    if (this.destroyed || !this.exam()) return;
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', this.beforeUnloadHandler);
      document.addEventListener('visibilitychange', this.visibilityHandler);
    }
    this.updateTimer();
    if (!this.expired()) this.timer = setInterval(() => this.updateTimer(), 1000);
  }

  private loadLegacyExam(): void {
    const exam = this.examService.getExam(this.examId);
    if (!exam || !exam.questions.length) {
      this.error.set('Exam not found.');
      return;
    }
    this.legacyExam = exam;
    const draft = this.examService.getDraft(this.examId);
    this.startedAt = draft?.startedAt ?? new Date().toISOString();
    this.deadline = draft
      ? Date.parse(draft.deadlineAt)
      : Date.now() + exam.durationMinutes * 60_000;
    this.currentQuestionIndex.set(draft?.currentQuestionIndex ?? 0);
    this.answers.set(
      Object.fromEntries(
        (draft?.answers ?? [])
          .filter((a) => a.selectedAnswerIndex !== null)
          .map((a) => [a.questionId, a.selectedAnswerIndex as number]),
      ),
    );
    this.exam.set({
      id: exam.id,
      title: exam.title,
      subject: exam.subject,
      type: exam.type,
      questions: exam.questions,
    });
    this.saveCurrentDraft();
  }

  private async loadBackendExam(): Promise<void> {
    try {
      const details = await this.backendExamService.getExam(this.examId);
      if (this.destroyed) return;
      if (details.status !== 'IN_PROGRESS' || !details.deadlineAt) {
        throw new Error('This exam is not available for taking.');
      }
      const deadline = Date.parse(details.deadlineAt);
      if (!Number.isFinite(deadline)) {
        throw new Error('The server returned an invalid exam deadline.');
      }
      this.backendExam = details;
      this.deadline = deadline;
      this.startedAt = details.startedAt ?? new Date().toISOString();
      this.exam.set({
        id: details.attemptId,
        title: `${details.mode === 'PRACTICE' ? 'Practice' : 'Exam'} · ${details.difficulty}`,
        subject: `Subject ${details.subjectId}`,
        type: 'backend',
        questions: details.questions,
      });
      this.restoreBackendDraft();
    } catch (err: unknown) {
      if (!this.destroyed) {
        console.error('Failed to load backend exam:', err);
        this.error.set(err instanceof Error ? err.message : 'Could not load exam.');
      }
    } finally {
      if (!this.destroyed) this.loading.set(false);
    }
  }

  private restoreBackendDraft(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return;
      const draft = JSON.parse(raw) as {
        currentQuestionIndex?: number;
        answers?: Record<string, number>;
      };
      const allowed = new Map(this.exam()!.questions.map((q) => [q.id, q.options.length]));
      const restored: Record<number, number> = {};
      for (const [idText, value] of Object.entries(draft.answers ?? {})) {
        const id = Number(idText);
        if (allowed.has(id) && Number.isInteger(value) && value >= 0 && value < allowed.get(id)!) {
          restored[id] = value;
        }
      }
      this.answers.set(restored);
      const index = draft.currentQuestionIndex ?? 0;
      if (Number.isInteger(index) && index >= 0 && index < this.totalQuestions()) {
        this.currentQuestionIndex.set(index);
      }
    } catch {
      // Ignore damaged or unavailable browser storage.
    }
  }

  private saveCurrentDraft(): void {
    if (!this.exam() || this.submitted()) return;
    if (this.isBackendExam) {
      if (typeof localStorage === 'undefined') return;
      try {
        localStorage.setItem(
          this.storageKey,
          JSON.stringify({
            currentQuestionIndex: this.currentQuestionIndex(),
            answers: this.answers(),
          }),
        );
      } catch {
        /* Storage may be disabled. */
      }
      return;
    }
    if (!this.legacyExam) return;
    const draft: ExamDraft = {
      examId: this.legacyExam.id,
      startedAt: this.startedAt,
      deadlineAt: new Date(this.deadline).toISOString(),
      currentQuestionIndex: this.currentQuestionIndex(),
      answers: this.legacyExam.questions.map((q) => ({
        questionId: q.id,
        selectedAnswerIndex: this.answers()[q.id] ?? null,
      })),
    };
    this.examService.saveDraft(draft);
  }

  private updateTimer(): void {
    if (this.submitted()) return;
    const remaining = Math.max(0, Math.ceil((this.deadline - Date.now()) / 1000));
    this.remainingSeconds.set(remaining);
    if (remaining !== 0) return;
    this.stopTimer();
    if (this.isBackendExam) {
      this.expired.set(true);
      this.showSubmitConfirmation.set(false);
      this.saveCurrentDraft();
      this.error.set(
        'Time has expired. The backend currently rejects late submissions. Your local answers are preserved; an expiry-finalization endpoint is needed to grade this attempt.',
      );
    } else if (!this.submitting()) {
      void this.submitExam(true);
    }
  }

  selectAnswer(questionId: number, optionIndex: number): void {
    this.updateTimer();
    if (this.locked()) return;
    const question = this.exam()?.questions.find((q) => q.id === questionId);
    if (
      !question ||
      !Number.isInteger(optionIndex) ||
      optionIndex < 0 ||
      optionIndex >= question.options.length
    )
      return;
    this.answers.update((current) => ({ ...current, [questionId]: optionIndex }));
    this.saveCurrentDraft();
  }

  isSelected(questionId: number, optionIndex: number): boolean {
    return this.answers()[questionId] === optionIndex;
  }
  isAnswered(questionId: number): boolean {
    return this.answers()[questionId] !== undefined;
  }
  goToQuestion(index: number): void {
    this.updateTimer();
    if (this.locked() || index < 0 || index >= this.totalQuestions()) return;
    this.currentQuestionIndex.set(index);
    this.saveCurrentDraft();
  }
  nextQuestion(): void {
    this.goToQuestion(this.currentQuestionIndex() + 1);
  }
  previousQuestion(): void {
    this.goToQuestion(this.currentQuestionIndex() - 1);
  }
  requestSubmit(): void {
    this.updateTimer();
    if (!this.locked()) this.showSubmitConfirmation.set(true);
  }
  cancelSubmit(): void {
    this.showSubmitConfirmation.set(false);
  }

  canLeave(): boolean {
    if (this.submitted() || typeof window === 'undefined') return true;
    this.saveCurrentDraft();
    return window.confirm(
      'Your exam is still in progress. Your answers are saved on this device, but the timer will continue running. Leave this page?',
    );
  }

  async submitExam(fromTimer = false): Promise<void> {
    if (!this.exam() || this.locked()) return;
    if (!fromTimer) this.updateTimer();
    if (this.locked()) return;
    this.submitting.set(true);
    this.showSubmitConfirmation.set(false);
    this.error.set('');
    this.stopTimer();

    const answers: ExamAnswer[] = this.exam()!.questions.map((q) => ({
      questionId: q.id,
      selectedAnswerIndex: this.answers()[q.id] ?? null,
    }));
    try {
      if (this.isBackendExam) {
        await this.backendExamService.submitExam(this.examId, { answers });
        this.submitted.set(true);
        if (typeof localStorage !== 'undefined') localStorage.removeItem(this.storageKey);
        await this.router.navigate(['/exams/backend', this.examId, 'result']);
      } else {
        const attempt = this.examService.submitExam(this.examId, answers, this.startedAt);
        this.submitted.set(true);
        this.examService.clearDraft(this.examId);
        await this.router.navigate(['/exams', 'result', attempt.id]);
      }
    } catch (err: unknown) {
      console.error('Exam submission failed:', err);
      this.error.set(
        'Submission failed. Your answers are saved. Check your connection and retry before the deadline.',
      );
      this.saveCurrentDraft();
    } finally {
      this.submitting.set(false);
      if (!this.submitted() && !this.destroyed) {
        this.updateTimer();
        if (!this.expired()) this.timer = setInterval(() => this.updateTimer(), 1000);
      }
    }
  }

  private stopTimer(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.stopTimer();
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', this.beforeUnloadHandler);
      document.removeEventListener('visibilitychange', this.visibilityHandler);
    }
    this.saveCurrentDraft();
  }
}
