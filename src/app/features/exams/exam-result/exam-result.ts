
import {
  Component,
  computed,
  inject,
  OnInit,
  signal
} from '@angular/core';
import { BackButton } from '../../../shared/components/back-button/back-button';
import {
  ActivatedRoute,
  RouterLink
} from '@angular/router';

import { ExamService } from '../../../core/services/exam';

import { BackendExamService } from '../../../core/services/backend-exam-service';

import {
  BackendExamResult
} from '../../../core/models/backend-exam';

type ReviewQuestion = {
  questionId: number;
  question: string;
  options: string[];
  selectedAnswerIndex: number | null;
  correctAnswerIndex: number;
  isCorrect: boolean;
  explanation: string;
  difficulty?: string;
  topic?: string | null;
};

type DisplayExamResult = {
  examId: number;
  examTitle: string;
  subject: string;
  scorePercentage: number;
  passed: boolean;
  correctAnswers: number;
  incorrectAnswers: number;
  skippedQuestions: number;
  totalQuestions: number;
  timeTakenSeconds: number;
  results: ReviewQuestion[];
};

@Component({
  selector: 'app-exam-result',
  standalone: true,
  imports: [RouterLink, BackButton],
  templateUrl: './exam-result.html',
  styleUrl: './exam-result.scss'
})
export class ExamResult implements OnInit {

  private readonly route = inject(ActivatedRoute);

  private readonly examService = inject(ExamService);

  private readonly backendExamService =
    inject(BackendExamService);

  readonly isBackendExam =
    this.route.snapshot.routeConfig?.path
      ?.includes('backend') ?? false;

  readonly attemptId =
    this.route.snapshot.paramMap.get('attemptId') ?? '';

  readonly loading = signal(this.isBackendExam);

  readonly error = signal('');

  readonly attempt = signal<DisplayExamResult | null>(
    this.isBackendExam
      ? null
      : this.loadLegacyResult()
  );

  readonly hasResult = computed(
    () => this.attempt() !== null
  );

  async ngOnInit(): Promise<void> {

    if (!this.isBackendExam) {
      return;
    }

    const attemptId = Number(this.attemptId);

    if (
      !Number.isSafeInteger(attemptId) ||
      attemptId <= 0
    ) {
      this.error.set('Invalid exam attempt ID.');
      this.loading.set(false);
      return;
    }

    try {

      const result =
        await this.backendExamService.getResult(
          attemptId
        );

      this.attempt.set(
        this.mapBackendResult(result)
      );

    } catch (error) {

      console.error(
        'Failed to load exam results:',
        error
      );

      this.error.set(
        'Unable to load exam results. ' +
        'Please verify that the exam was submitted.'
      );

    } finally {
      this.loading.set(false);
    }
  }

  private loadLegacyResult():
    DisplayExamResult | null {

    const legacy =
      this.examService.getAttempt(this.attemptId);

    if (!legacy) {
      return null;
    }

    const correctAnswers = legacy.correctAnswers;
    const totalQuestions = legacy.totalQuestions;

    return {
      examId: legacy.examId,
      examTitle: legacy.examTitle,
      subject: legacy.subject,
      scorePercentage: legacy.scorePercentage,
      passed: legacy.passed,
      correctAnswers,
      incorrectAnswers:
        totalQuestions - correctAnswers,
      skippedQuestions: 0,
      totalQuestions,
      timeTakenSeconds: legacy.timeTakenSeconds,
      results: legacy.results.map(question => ({
        questionId: question.questionId,
        question: question.question,
        options: question.options,
        selectedAnswerIndex:
          question.selectedAnswerIndex,
        correctAnswerIndex:
          question.correctAnswerIndex,
        isCorrect: question.isCorrect,
        explanation: question.explanation
      }))
    };
  }

  private mapBackendResult(
    result: BackendExamResult
  ): DisplayExamResult {

    const startedAt = result.startedAt
      ? Date.parse(result.startedAt)
      : NaN;

    const submittedAt =
      Date.parse(result.submittedAt);

    const timeTakenSeconds =
      Number.isFinite(startedAt) &&
      Number.isFinite(submittedAt)
        ? Math.max(
            0,
            Math.floor(
              (submittedAt - startedAt) / 1000
            )
          )
        : 0;

    return {
      examId: result.attemptId,
      examTitle: `AI ${result.mode === 'PRACTICE'
        ? 'Practice Quiz'
        : 'Exam'}`,
      subject: `Subject #${result.subjectId}`,
      scorePercentage: result.scorePercentage,
      passed: result.passed,
      correctAnswers: result.correctAnswers,
      incorrectAnswers: result.incorrectAnswers,
      skippedQuestions: result.skippedQuestions,
      totalQuestions: result.totalQuestions,
      timeTakenSeconds,
      results: result.questions.map(question => ({
        questionId: question.questionId,
        question: question.question,
        options: question.options,
        selectedAnswerIndex:
          question.selectedAnswerIndex,
        correctAnswerIndex:
          question.correctAnswerIndex,
        isCorrect: question.correct,
        explanation:
          question.explanation ??
          'No explanation available.',
        difficulty: question.difficulty,
        topic: question.topic
      }))
    };
  }
}
