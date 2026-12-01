import {
  Component,
  computed,
  effect,
  input,
  output,
  signal
} from '@angular/core';

import {
  MatIconModule
} from '@angular/material/icon';

import type {
  KnowledgeCheckState,
  KnowledgeCheckQuestionResponse,
  KnowledgeCheckEvaluationResponse
} from '../../../core/models/knowledge-check';

@Component({
  selector: 'app-knowledge-check',
  standalone: true,
  imports: [MatIconModule],
  templateUrl: './knowledge-check.html',
  styleUrl: './knowledge-check.scss'
})
export class KnowledgeCheck {

  // ==================================================
  // INPUTS
  // ==================================================

  readonly question =
    input<KnowledgeCheckQuestionResponse | null>(null);

  readonly evaluation =
    input<KnowledgeCheckEvaluationResponse | null>(null);

  readonly state =
    input<KnowledgeCheckState>('idle');

  readonly errorMessage = input('');

  readonly attemptNumber = input(1);

  readonly voiceEnabled = input(false);

  readonly microphoneEnabled = input(false);

  readonly teacherSpeaking = input(false);

  readonly speechTranscript = input('');

  readonly liveCaption = input('');

  // ==================================================
  // OUTPUTS
  // ==================================================

  readonly answerSubmitted = output<string>();

  readonly hintRequested = output<void>();

  readonly replayQuestionRequested = output<void>();

  readonly replayFeedbackRequested = output<void>();

  readonly microphoneRequested = output<void>();

  readonly retryRequested = output<void>();

  readonly regenerateRequested = output<void>();

  readonly continueRequested = output<void>();

  readonly skipRequested = output<void>();

  // ==================================================
  // LOCAL UI STATE
  // ==================================================

  readonly maxAnswerLength = 4000;

  readonly studentAnswer = signal('');

  readonly hintVisible = signal(false);

  // ==================================================
  // COMPUTED STATE
  // ==================================================

  readonly answerLength = computed(() =>
    this.studentAnswer().length
  );

  readonly busy = computed(() => {

    const state = this.state();

    return (
      state === 'generating' ||
      state === 'evaluating'
    );
  });

  readonly answerEditable = computed(() => {

    const state = this.state();

    return (
      state === 'waiting-for-answer' ||
      state === 'listening' ||
      (
        state === 'error' &&
        this.question() !== null &&
        this.evaluation() === null
      )
    );
  });

  readonly canSubmitAnswer = computed(() => {

    const answer = this.studentAnswer().trim();

    const state = this.state();

    return (

      this.question() !== null &&

      this.evaluation() === null &&

      (
        state === 'waiting-for-answer' ||
        state === 'error'
      ) &&

      !this.teacherSpeaking() &&

      answer.length > 0 &&

      this.answerLength() <= this.maxAnswerLength

    );
  });

  readonly canReplayQuestion = computed(() => {

    return (

      this.voiceEnabled() &&

      this.question() !== null &&

      !this.teacherSpeaking() &&

      this.state() === 'waiting-for-answer'

    );
  });

  readonly canUseMicrophone = computed(() => {

    return (

      this.microphoneEnabled() &&

      !this.teacherSpeaking() &&

      (
        this.state() === 'waiting-for-answer' ||
        this.state() === 'listening'
      )

    );
  });

  readonly canReplayFeedback = computed(() => {

    return (

      this.voiceEnabled() &&

      this.evaluation() !== null &&

      this.state() === 'feedback' &&

      !this.teacherSpeaking()

    );
  });

  readonly canRetry = computed(() => {

    return (

      this.state() === 'feedback' &&

      this.evaluation()?.retryRecommended === true &&

      !this.teacherSpeaking()

    );
  });

  readonly canContinue = computed(() => {

    return (

      this.evaluation() !== null &&

      (
        this.state() === 'feedback' ||
        this.state() === 'explaining'
      )

    );
  });

  readonly difficultyLabel = computed(() => {

    switch (this.question()?.difficulty) {

      case 'ADVANCED':
        return 'Advanced';

      case 'INTERMEDIATE':
        return 'Intermediate';

      default:
        return 'Basic';
    }
  });

  readonly statusLabel = computed(() => {

    switch (this.state()) {

      case 'generating':
        return 'Preparing your question';

      case 'asking':
        return 'Ish is asking a question';

      case 'waiting-for-answer':
        return 'Waiting for your answer';

      case 'listening':
        return 'Listening to your answer';

      case 'evaluating':
        return 'Reviewing your understanding';

      case 'explaining':
        return 'Ish is explaining the answer';

      case 'feedback':
        return 'Review your feedback';

      case 'completed':
        return 'Knowledge check completed';

      case 'skipped':
        return 'Knowledge check skipped';

      case 'error':
        return 'Something went wrong';

      default:
        return 'Ready';
    }
  });

  readonly statusIcon = computed(() => {

    switch (this.state()) {

      case 'generating':
      case 'evaluating':
        return 'hourglass_top';

      case 'asking':
      case 'explaining':
        return 'graphic_eq';

      case 'listening':
        return 'mic';

      case 'feedback':
      case 'completed':
        return 'check_circle_outline';

      case 'error':
        return 'error_outline';

      default:
        return 'chat_bubble_outline';
    }
  });

  // ==================================================
  // ASSESSMENT PRESENTATION
  // ==================================================

  readonly assessmentLabel = computed(() => {

    switch (this.evaluation()?.assessment) {

      case 'CORRECT':
        return 'Correct answer';

      case 'PARTIALLY_CORRECT':
        return 'Partially correct';

      case 'INCORRECT':
        return 'Let’s review this concept';

      default:
        return '';
    }
  });

  readonly assessmentIcon = computed(() => {

    switch (this.evaluation()?.assessment) {

      case 'CORRECT':
        return 'check_circle';

      case 'PARTIALLY_CORRECT':
        return 'tips_and_updates';

      case 'INCORRECT':
        return 'menu_book';

      default:
        return 'info_outline';
    }
  });

  readonly assessmentClass = computed(() => {

    switch (this.evaluation()?.assessment) {

      case 'CORRECT':
        return 'correct';

      case 'PARTIALLY_CORRECT':
        return 'partial';

      case 'INCORRECT':
        return 'incorrect';

      default:
        return '';
    }
  });

  // ==================================================
  // INITIALIZATION
  // ==================================================

  constructor() {

    // Reset the local form when a new question arrives.

    effect(() => {

      this.question();

      this.studentAnswer.set('');

      this.hintVisible.set(false);
    });

    // Reset the answer when the parent starts a retry.

    effect(() => {

      this.attemptNumber();

      this.studentAnswer.set('');
    });

    // Synchronize the recognized student speech.

    effect(() => {

      const transcript = this.speechTranscript();

      if (transcript.trim()) {

        this.studentAnswer.set(
          transcript.slice(0, this.maxAnswerLength)
        );
      }
    });
  }

  // ==================================================
  // STUDENT ANSWER
  // ==================================================

  onAnswerInput(event: Event): void {

    if (!this.answerEditable()) {
      return;
    }

    const target =
      event.target as HTMLTextAreaElement | null;

    if (!target) {
      return;
    }

    this.studentAnswer.set(

      target.value.slice(
        0,
        this.maxAnswerLength
      )

    );
  }

  submitAnswer(): void {

    if (!this.canSubmitAnswer()) {
      return;
    }

    this.answerSubmitted.emit(
      this.studentAnswer().trim()
    );
  }

  // ==================================================
  // HINT
  // ==================================================

  toggleHint(): void {

    if (
      !this.question()?.hint ||
      this.busy()
    ) {
      return;
    }

    const visible = !this.hintVisible();

    this.hintVisible.set(visible);

    if (visible) {

      this.hintRequested.emit();
    }
  }

  // ==================================================
  // VOICE CONTROLS
  // ==================================================

  replayQuestion(): void {

    if (!this.canReplayQuestion()) {
      return;
    }

    this.replayQuestionRequested.emit();
  }

  replayFeedback(): void {

    if (!this.canReplayFeedback()) {
      return;
    }

    this.replayFeedbackRequested.emit();
  }

  toggleMicrophone(): void {

    if (!this.canUseMicrophone()) {
      return;
    }

    this.microphoneRequested.emit();
  }

  // ==================================================
  // RETRY AND REGENERATION
  // ==================================================

  retry(): void {

    if (!this.canRetry()) {
      return;
    }

    this.retryRequested.emit();
  }

  regenerate(): void {

    if (
      this.state() !== 'error' ||
      this.question() !== null
    ) {
      return;
    }

    this.regenerateRequested.emit();
  }

  // ==================================================
  // CLASSROOM CONTINUATION
  // ==================================================

  continueLearning(): void {

    if (!this.canContinue()) {
      return;
    }

    this.continueRequested.emit();
  }

  skip(): void {

    if (
      this.state() === 'completed' ||
      this.state() === 'skipped'
    ) {
      return;
    }

    this.skipRequested.emit();
  }

}