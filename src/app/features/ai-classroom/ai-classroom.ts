import { AiRateLimit, AiRateLimitError } from '../../core/services/ai-rate-limit';
import { MarkdownRenderer } from '../../shared/components/markdown-renderer/markdown-renderer';
import {
  ClassroomTeachingStream,
  TeachingSentence,
} from '../../core/services/classroom-teaching-stream';
import { Auth } from '../../core/services/auth';
import { ClassroomPlayback } from './services/classroom-playback';
import { ClassroomPlayer } from './components/classroom-player/classroom-player';

import {
  Component,
  HostListener,
  computed,
  effect,
  ElementRef,
  inject,
  OnDestroy,
  OnInit,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CodingPracticeApiService } from '../../core/services/coding-practice-api';

import {
  CODING_PRACTICE_DIFFICULTIES,
  isCodingExerciseLanguage,
} from '../../core/models/coding-practice';

import type {
  CodingPracticeDifficulty,
  CodingPracticeExerciseResponse,
  CodingPracticeExercisePageResponse,
  CodingPracticeExerciseState,
  CodingPracticeExerciseTab,
  CodingPracticeMode,
} from '../../core/models/coding-practice';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { KnowledgeCheck } from './knowledge-check/knowledge-check';
import { AccountSettingsService, AiPreferences } from '../../core/services/account-settings';
import { firstValueFrom, map, timeout } from 'rxjs';
import { KnowledgeCheckApiService } from '../../core/services/knowledge-check-api';

import type {
  KnowledgeCheckDifficulty,
  KnowledgeCheckMode,
  KnowledgeCheckState,
  KnowledgeCheckQuestionResponse,
  KnowledgeCheckEvaluationResponse,
  KnowledgeCheckAttempt,
} from '../../core/models/knowledge-check';
import { DetailedTheory, type TheoryPlaybackState } from './detailed-theory/detailed-theory';
import {
  LessonWhiteboardApiService,
  WhiteboardAction,
  toWhiteboardActions,
} from '../../core/services/lesson-whiteboard-api';
import { ClassroomPreparation } from './classroom-preparation/classroom-preparation';
import { GeminiLive } from '../../core/services/gemini-live';
import { GeminiLiveApi } from '../../core/services/gemini-live-api';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { ChapterNotes } from '../learning-library/components/chapter-notes/chapter-notes';
import { ClassroomTheory } from './services/classroom-theory';

import type { LessonTheoryResponse } from '../../core/models/lesson-theory';
import {
  ClassroomWorkspaceService,
  LessonWorkspaceConfig,
} from '../../core/services/classroom-workspace';

import { CodeLanguage } from './components/monaco-workspace/monaco-workspace';

import {
  LessonCodeApiService,
  LessonCodeExample,
  CodeTeachingEvent,
} from '../../core/services/lesson-code-api';
import { LessonVisual, DiagramAction } from './lesson-visual/lesson-visual';
import { AdaptiveTeachingStage } from './components/adaptive-teaching-stage/adaptive-teaching-stage';

import { LessonService } from '../../core/services/lesson';
import { TeacherVoice } from '../../core/services/teacher-voice';
import { StudentSpeech } from '../../core/services/student-speech';
import { TeachingScriptService } from '../../core/services/teaching-script';
import { TeachingEvent } from '../../core/models/teaching-event';
import { StudentQuestionApiService } from '../../core/services/student-question-api';

interface ClassroomMessage {
  role: 'student' | 'teacher';
  content: string;
}

interface KnowledgeCheckContext {
  lessonId: number;
  stepId: number;
  stepIndex: number;
  trigger: 'manual' | 'automatic';
}

interface ClassroomVisualNarrationEvent {
  text: string;

  highlightLine: number | null;

  sentenceIndex: number;
}

interface ClassroomSessionPreferences {
  voiceName: string;
  speechRate: number;
  captionsEnabled: boolean;
  autoAdvance: boolean;
  knowledgeCheckMode: KnowledgeCheckMode;
}

interface TeachingCheckpoint {
  lessonId: number;
  stepIndex: number;
  sentenceIndex: number;
  phase: TeachingPhase;
  codeLineIndex: number;
  visualEventIndex: number;
  codeNarrationIndex: number;
}

type TeachingPhase = 'CONCEPT' | 'VISUAL' | 'LIVE_CODING';

interface LiveCodeLine {
  lineNumber: number;
  code: string;
  explanation: string;
}

@Component({
  selector: 'app-ai-classroom',
  standalone: true,
  imports: [
    MarkdownRenderer,
    FormsModule,
    RouterLink,
    AdaptiveTeachingStage,
    ClassroomPlayer,
    ChapterNotes,
    MatIconModule,
    DetailedTheory,
    ClassroomPreparation,
    KnowledgeCheck,
    MatSelectModule,
    MatFormFieldModule,
    MatSlideToggleModule,
    MatSelectModule,
    MatFormFieldModule,
    MatSlideToggleModule,
    MatTooltipModule,
  ],
  templateUrl: './ai-classroom.html',
  styleUrl: './ai-classroom.scss',
})
export class AiClassroom implements OnDestroy {
  private readonly limits = inject(AiRateLimit);
  readonly questionRetrySeconds = computed(() => this.limits.remaining('chat'));
  readonly teachingRetrySeconds = computed(() => this.limits.remaining('teaching'));

  readonly demonstrationPreview = signal(false);
  followCurrentExplanation(): void {
    requestAnimationFrame(() => {
      if (this.destroyed) return;
      const screen = this.classroomScreen()?.nativeElement;
      const container = this.liveCaptionContainer()?.nativeElement;
      const sentence = container?.querySelector<HTMLElement>('.caption-sentence.active-sentence');
      const target =
        this.teachingPhase() !== 'CONCEPT'
          ? screen?.querySelector<HTMLElement>('.teaching-board')
          : (sentence ?? container ?? screen?.querySelector<HTMLElement>('.teacher-stage'));
      target?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    });
  }
  readonly screenMode = signal<'standard' | 'theater'>('theater');
  readonly fullscreenActive = signal(false);
  readonly screenError = signal('');
  private readonly classroomScreen = viewChild<ElementRef<HTMLElement>>('classroomScreen');
  private fullscreenPending = false;

  @HostListener('document:fullscreenchange')
  onClassroomFullscreenChange(): void {
    const screen = this.classroomScreen()?.nativeElement;
    this.fullscreenActive.set(!!screen && screen.ownerDocument.fullscreenElement === screen);
  }

  async toggleClassroomFullscreen(): Promise<void> {
    const screen = this.classroomScreen()?.nativeElement;
    if (!screen || this.fullscreenPending) return;
    this.screenError.set('');
    const doc = screen.ownerDocument;
    this.fullscreenPending = true;
    try {
      if (doc.fullscreenElement === screen) {
        await doc.exitFullscreen();
      } else if (doc.fullscreenElement) {
        this.screenError.set('Exit the current fullscreen view first.');
      } else if (typeof screen.requestFullscreen === 'function' && doc.fullscreenEnabled) {
        await screen.requestFullscreen();
      } else {
        this.screenError.set(
          'Fullscreen is unavailable in this browser. Theater view is still available.',
        );
      }
    } catch {
      this.screenError.set('Could not change fullscreen mode. Please try again.');
    } finally {
      this.fullscreenPending = false;
      this.onClassroomFullscreenChange();
    }
  }

  private readonly route = inject(ActivatedRoute);
  readonly visualCue = computed(() => this.highlightedSentenceIndex());

  readonly classroomTheory = inject(ClassroomTheory);

  readonly detailedTheoryOpen = signal(false);

  readonly theoryPlaybackState = signal<TheoryPlaybackState>('idle');

  readonly theoryActiveSentenceIndex = signal(-1);

  readonly theoryPlaybackError = signal('');

  readonly theoryClassroomInterrupted = signal(false);

  private readonly theoryTeachingSentences = signal<string[]>([]);

  private theoryPlaybackOperation = 0;
  readonly teacherVoiceSettingsExpanded = signal(false);
  readonly classroomControlsExpanded = signal(false);

  toggleClassroomControls(): void {
    this.classroomControlsExpanded.update((expanded) => !expanded);
  }

  readonly classroomBehaviorSettingsExpanded = signal(false);
  private readonly codingPracticeApi = inject(CodingPracticeApiService);
  private readonly studentPracticeDrafts = signal<Record<string, string>>({});

  readonly realTimeVoiceSettingsExpanded = signal(false);
  toggleTeacherVoiceSettings(): void {
    this.teacherVoiceSettingsExpanded.update((expanded) => !expanded);
  }

  toggleClassroomBehaviorSettings(): void {
    this.classroomBehaviorSettingsExpanded.update((expanded) => !expanded);
  }

  toggleRealTimeVoiceSettings(): void {
    this.realTimeVoiceSettingsExpanded.update((expanded) => !expanded);
  }

  private theoryClassroomCheckpoint: TeachingCheckpoint | null = null;

  readonly knowledgeCheckSettingsExpanded = signal(false);
  toggleKnowledgeCheckSettings(): void {
    this.knowledgeCheckSettingsExpanded.update((expanded) => !expanded);
  }

  private theoryResumeClassroomOnClose = false;

  private readonly knowledgeCheckApi = inject(KnowledgeCheckApiService);
  private readonly savedClassroomPreferences = signal<ClassroomSessionPreferences | null>(null);

  readonly knowledgeCheckState = signal<KnowledgeCheckState>('idle');

  readonly knowledgeCheckQuestion = signal<KnowledgeCheckQuestionResponse | null>(null);

  readonly knowledgeCheckEvaluation = signal<KnowledgeCheckEvaluationResponse | null>(null);

  readonly knowledgeCheckError = signal('');

  readonly knowledgeCheckAttemptNumber = signal(1);

  readonly knowledgeCheckTranscript = signal('');

  readonly knowledgeCheckAttempts = signal<KnowledgeCheckAttempt[]>([]);

  private knowledgeCheckNarrationVersion = 0;

  readonly knowledgeCheckLiveCaption = computed(() => {
    const index = this.knowledgeCheckCaptionIndex();

    return this.knowledgeCheckCaptionSentences()[index] ?? '';
  });

  private readonly accountSettingsService = inject(AccountSettingsService);

  readonly classroomPreferences = signal<AiPreferences | null>(null);

  readonly classroomPreferencesLoaded = signal(false);

  readonly classroomPreferencesError = signal('');

  readonly captionsEnabled = signal(true);

  readonly speechRate = signal(1);

  readonly currentClassroomPreferences = computed((): ClassroomSessionPreferences => ({
    voiceName: this.teacherVoice.selectedVoiceName(),

    speechRate: this.speechRate(),

    captionsEnabled: this.captionsEnabled(),

    autoAdvance: this.autoAdvance(),

    knowledgeCheckMode: this.knowledgeCheckMode(),
  }));

  readonly hasClassroomOverrides = computed(() => {
    const saved = this.savedClassroomPreferences();

    if (!saved) {
      return false;
    }

    const current = this.currentClassroomPreferences();

    return (
      saved.voiceName !== current.voiceName ||
      saved.speechRate !== current.speechRate ||
      saved.captionsEnabled !== current.captionsEnabled ||
      saved.autoAdvance !== current.autoAdvance ||
      saved.knowledgeCheckMode !== current.knowledgeCheckMode
    );
  });

  readonly kokoroVoices = [
    {
      id: 'af_heart',
      name: 'Heart',
      gender: 'Female',
    },
    {
      id: 'af_bella',
      name: 'Bella',
      gender: 'Female',
    },
    {
      id: 'af_sarah',
      name: 'Sarah',
      gender: 'Female',
    },
    {
      id: 'am_michael',
      name: 'Michael',
      gender: 'Male',
    },
    {
      id: 'am_adam',
      name: 'Adam',
      gender: 'Male',
    },
  ];

  private async loadClassroomPreferences(isCurrent: () => boolean): Promise<void> {
    if (!isCurrent()) {
      return;
    }

    this.classroomPreferencesLoaded.set(false);

    this.classroomPreferencesError.set('');

    this.classroomPreferences.set(null);

    this.savedClassroomPreferences.set(null);

    // ==========================================
    // RESET CLASSROOM DEFAULTS
    // ==========================================

    this.autoAdvance.set(false);

    this.captionsEnabled.set(true);

    this.speechRate.set(1);

    this.knowledgeCheckMode.set('adaptive');

    this.teacherVoice.setVoice('af_heart');

    this.teacherVoice.setSpeechRate(1);

    try {
      const preferences = await firstValueFrom(
        this.accountSettingsService.getAiPreferences().pipe(timeout(5000)),
      );

      if (!isCurrent()) {
        return;
      }

      // ==========================================
      // STORE ORIGINAL ACCOUNT PREFERENCES
      // ==========================================

      this.classroomPreferences.set({
        ...preferences,
      });

      // ==========================================
      // APPLY NORMALIZED CLASSROOM PREFERENCES
      // ==========================================

      this.applyClassroomPreferences(preferences);

      // ==========================================
      // CAPTURE ORIGINAL CLASSROOM SETTINGS
      // ==========================================

      this.savedClassroomPreferences.set({
        ...this.currentClassroomPreferences(),
      });
    } catch (error) {
      if (!isCurrent()) {
        return;
      }

      this.classroomPreferencesError.set(
        'Unable to load your saved AI preferences. ' + 'Default classroom settings are being used.',
      );

      this.savedClassroomPreferences.set({
        ...this.currentClassroomPreferences(),
      });
    } finally {
      if (isCurrent()) {
        this.classroomPreferencesLoaded.set(true);
      }
    }
  }

  readonly resetClassroomPreferencesDisabled = computed(() => {
    return (
      this.voiceSettingsDisabled() ||
      !this.savedClassroomPreferences() ||
      !this.hasClassroomOverrides()
    );
  });

  resetClassroomPreferences(): void {
    if (this.destroyed || this.resetClassroomPreferencesDisabled()) {
      return;
    }

    const saved = this.savedClassroomPreferences();

    if (!saved) {
      return;
    }

    // ==========================================
    // RESTORE TEACHER VOICE
    // ==========================================

    this.teacherVoice.setVoice(saved.voiceName);

    // ==========================================
    // RESTORE SPEAKING SPEED
    // ==========================================

    this.speechRate.set(saved.speechRate);

    this.teacherVoice.setSpeechRate(saved.speechRate);

    // ==========================================
    // RESTORE CAPTIONS
    // ==========================================

    if (this.captionsEnabled() !== saved.captionsEnabled) {
      this.toggleCaptions();
    }

    // ==========================================
    // RESTORE AUTO ADVANCE
    // ==========================================

    this.autoAdvance.set(saved.autoAdvance);

    // ==========================================
    // RESTORE KNOWLEDGE CHECK MODE
    // ==========================================

    this.knowledgeCheckMode.set(saved.knowledgeCheckMode);
  }

  readonly classroomPreferencesResetLabel = computed(() => {
    return this.classroomPreferences()
      ? 'Reset to Saved Preferences'
      : 'Reset to Default Preferences';
  });

  readonly voiceSettingsDisabled = computed(() => {
    return (
      this.lessonLoading() ||
      !this.classroomPreferencesLoaded() ||
      this.playbackState() !== 'idle' ||
      this.teacherVoice.speaking() ||
      this.teacherVoice.paused() ||
      this.liveModeEnabled() ||
      this.liveModeLoading() ||
      this.knowledgeCheckOpen() ||
      this.detailedTheoryOpen() ||
      this.askIshOpen()
    );
  });

  private resolveClassroomVoice(voiceName: string | null | undefined): string {
    const voice = voiceName?.trim();

    if (voice && this.kokoroVoices.some((item) => item.id === voice)) {
      return voice;
    }

    switch (voice) {
      case 'Aoede':
        return 'af_bella';

      case 'Leda':
        return 'af_sarah';

      case 'Puck':
      case 'Orus':
        return 'am_michael';

      case 'Charon':
      case 'Fenrir':
        return 'am_adam';

      case 'Kore':
      case 'Zephyr':
      default:
        return 'af_heart';
    }
  }

  private applyClassroomPreferences(preferences: AiPreferences): void {
    // ==========================================
    // TEACHER VOICE
    // ==========================================

    const voice = this.resolveClassroomVoice(preferences.voiceName);

    this.teacherVoice.setVoice(voice);

    // ==========================================
    // SPEAKING SPEED
    // ==========================================

    const speed = Number(preferences.speechRate);

    const safeSpeed = Number.isFinite(speed)
      ? Math.round(Math.min(1.5, Math.max(0.7, speed)) * 100) / 100
      : 1.0;

    this.speechRate.set(safeSpeed);

    this.teacherVoice.setSpeechRate(safeSpeed);

    // ==========================================
    // LIVE CAPTIONS
    // ==========================================

    this.captionsEnabled.set(preferences.captionsEnabled !== false);

    // ==========================================
    // AUTO ADVANCE
    // ==========================================

    this.autoAdvance.set(preferences.autoAdvance === true);

    // ==========================================
    // KNOWLEDGE CHECK FREQUENCY
    // ==========================================

    const mode = preferences.knowledgeCheckMode;

    this.knowledgeCheckMode.set(
      mode === 'off' || mode === 'adaptive' || mode === 'frequent' ? mode : 'adaptive',
    );
  }

  private speakKnowledgeCheckText(text: string, onFinished?: () => void): void {
    if (!this.knowledgeCheckOpen()) {
      return;
    }

    this.studentSpeech.stop();

    this.stopKnowledgeCheckNarration();

    this.knowledgeCheckVoiceError.set('');

    const operation = this.knowledgeCheckOperation;

    const narrationVersion = this.knowledgeCheckNarrationVersion;

    const isValid = (): boolean => {
      return (
        this.isKnowledgeCheckSessionValid(operation) &&
        narrationVersion === this.knowledgeCheckNarrationVersion
      );
    };

    const sentences = this.teacherVoice.splitSentences(text);

    this.knowledgeCheckCaptionSentences.set(sentences);

    this.knowledgeCheckCaptionIndex.set(-1);

    if (!sentences.length) {
      onFinished?.();

      return;
    }

    if (!this.teacherVoice.supported()) {
      this.knowledgeCheckVoiceError.set(
        'Voice playback is unavailable. You can read the text instead.',
      );

      onFinished?.();

      return;
    }

    this.knowledgeCheckSpeaking.set(true);

    this.teacherVoice.speakSentences(
      sentences,

      (reason) => {
        if (!isValid()) {
          return;
        }

        this.knowledgeCheckSpeaking.set(false);

        if (reason === 'error') {
          this.knowledgeCheckVoiceError.set(
            'Unable to play the narration. You can read the text instead.',
          );
        }

        onFinished?.();
      },

      (sentenceIndex) => {
        if (!isValid()) {
          return;
        }

        this.knowledgeCheckCaptionIndex.set(sentenceIndex);
      },
    );
  }

  readonly knowledgeCheckVoiceEnabled = computed(() => {
    return (
      this.knowledgeCheckOpen() &&
      this.teacherVoice.supported() &&
      !this.liveModeEnabled() &&
      !this.liveModeLoading()
    );
  });

  readonly knowledgeCheckMicrophoneEnabled = computed(() => {
    return (
      this.knowledgeCheckOpen() && this.studentSpeech.supported() && !this.knowledgeCheckSpeaking()
    );
  });

  private stopKnowledgeCheckNarration(): void {
    ++this.knowledgeCheckNarrationVersion;

    if (!this.knowledgeCheckOpen()) {
      return;
    }

    this.teacherVoice.stop();

    this.knowledgeCheckSpeaking.set(false);

    this.knowledgeCheckCaptionIndex.set(-1);
  }

  readonly knowledgeCheckOpen = signal(false);

  readonly knowledgeCheckMode = signal<KnowledgeCheckMode>('adaptive');

  readonly knowledgeCheckCaptionSentences = signal<string[]>([]);

  readonly knowledgeCheckCaptionIndex = signal(-1);

  readonly knowledgeCheckSpeaking = signal(false);

  readonly knowledgeCheckVoiceError = signal('');

  private knowledgeCheckOperation = 0;

  private knowledgeCheckContext: KnowledgeCheckContext | null = null;

  private knowledgeCheckCheckpoint: TeachingCheckpoint | null = null;

  private knowledgeCheckResumeClassroom = false;

  private readonly knowledgeCheckedSteps = new Set<string>();

  private adaptiveCheckDifficulty: KnowledgeCheckDifficulty = 'BASIC';
  private adaptiveNeedsPractice = false;

  private readonly completedTeachingSteps = new Set<string>();

  readonly knowledgeCheckDisabled = computed(() => {
    const state = this.playbackState();

    return (
      !this.currentStep() ||
      this.lessonLoading() ||
      this.classroomPreparationRequired() ||
      this.knowledgeCheckOpen() ||
      this.detailedTheoryOpen() ||
      this.askIshOpen() ||
      this.liveModeEnabled() ||
      this.liveModeLoading() ||
      state === 'listening' ||
      state === 'answering' ||
      state === 'waiting-for-student'
    );
  });

  setKnowledgeCheckMode(value: string): void {
    if (value !== 'off' && value !== 'adaptive' && value !== 'frequent') {
      return;
    }

    this.knowledgeCheckMode.set(value);
  }

  private isKnowledgeCheckSessionValid(operation: number): boolean {
    const context = this.knowledgeCheckContext;

    return (
      !this.destroyed &&
      this.knowledgeCheckOpen() &&
      operation === this.knowledgeCheckOperation &&
      context !== null &&
      context.lessonId === this.lessonId() &&
      context.stepId === this.currentStep()?.id &&
      context.stepIndex === this.currentStepIndex()
    );
  }
  private resetKnowledgeCheckSession(): void {
    ++this.knowledgeCheckOperation;

    ++this.knowledgeCheckNarrationVersion;

    if (this.knowledgeCheckOpen()) {
      this.studentSpeech.stop();

      this.teacherVoice.stop();
    }

    this.knowledgeCheckOpen.set(false);

    this.knowledgeCheckState.set('idle');

    this.knowledgeCheckQuestion.set(null);

    this.knowledgeCheckEvaluation.set(null);

    this.knowledgeCheckError.set('');

    this.knowledgeCheckVoiceError.set('');

    this.knowledgeCheckAttemptNumber.set(1);

    this.knowledgeCheckAttempts.set([]);

    this.knowledgeCheckTranscript.set('');

    this.knowledgeCheckCaptionSentences.set([]);

    this.knowledgeCheckCaptionIndex.set(-1);

    this.knowledgeCheckSpeaking.set(false);

    this.knowledgeCheckContext = null;

    this.knowledgeCheckCheckpoint = null;

    this.knowledgeCheckResumeClassroom = false;
  }

  openKnowledgeCheck(trigger: 'manual' | 'automatic' = 'manual'): void {
    if (this.destroyed || this.knowledgeCheckDisabled()) {
      return;
    }

    const lesson = this.lesson();

    const step = this.currentStep();

    if (!lesson || !step) {
      return;
    }

    const classroomState = this.playbackState();

    const checkpoint = this.captureCheckpoint();

    this.resetKnowledgeCheckSession();

    this.knowledgeCheckContext = {
      lessonId: lesson.id,

      stepId: step.id,

      stepIndex: this.currentStepIndex(),

      trigger,
    };

    this.knowledgeCheckCheckpoint = checkpoint;

    this.knowledgeCheckResumeClassroom = classroomState === 'teaching';

    // Invalidate existing classroom narration callbacks.

    ++this.operationId;

    this.cancelLiveCode();

    this.studentSpeech.stop();

    this.teacherVoice.stop();

    this.activeTeachingEvent.set(null);

    this.checkpoint = checkpoint;

    this.playbackState.set('waiting-for-student');

    this.notesOpen.set(false);

    this.knowledgeCheckOpen.set(true);

    this.teacherVoice.unlockAudio();

    void this.generateKnowledgeCheckQuestion();
  }
  private async generateKnowledgeCheckQuestion(): Promise<void> {
    const context = this.knowledgeCheckContext;

    if (!context || !this.knowledgeCheckOpen() || this.destroyed) {
      return;
    }

    const operation = ++this.knowledgeCheckOperation;

    this.studentSpeech.stop();

    this.stopKnowledgeCheckNarration();

    this.knowledgeCheckState.set('generating');

    this.knowledgeCheckQuestion.set(null);

    this.knowledgeCheckEvaluation.set(null);

    this.knowledgeCheckError.set('');

    this.knowledgeCheckVoiceError.set('');

    this.knowledgeCheckTranscript.set('');

    this.knowledgeCheckAttemptNumber.set(1);

    this.knowledgeCheckAttempts.set([]);

    this.knowledgeCheckCaptionSentences.set([]);

    try {
      const response = await firstValueFrom(
        this.knowledgeCheckApi.generateQuestion(
          context.lessonId,

          context.stepId,

          this.knowledgeCheckMode() === 'adaptive' ? this.adaptiveCheckDifficulty : 'BASIC',
        ),
      );

      if (!this.isKnowledgeCheckSessionValid(operation)) {
        return;
      }

      if (
        response.lessonId !== context.lessonId ||
        response.stepId !== context.stepId ||
        !response.question?.trim()
      ) {
        throw new Error('Invalid knowledge check question.');
      }

      this.knowledgeCheckQuestion.set(response);

      this.askKnowledgeCheckQuestion();
    } catch {
      if (!this.isKnowledgeCheckSessionValid(operation)) {
        return;
      }

      this.knowledgeCheckState.set('error');

      this.knowledgeCheckError.set(
        'Unable to generate a question. Please try again or continue learning.',
      );
    }
  }

  regenerateKnowledgeCheck(): void {
    if (
      !this.knowledgeCheckOpen() ||
      this.knowledgeCheckState() !== 'error' ||
      this.knowledgeCheckQuestion() !== null
    ) {
      return;
    }

    void this.generateKnowledgeCheckQuestion();
  }

  private askKnowledgeCheckQuestion(): void {
    const question = this.knowledgeCheckQuestion();

    if (!question || !this.knowledgeCheckOpen()) {
      return;
    }

    this.knowledgeCheckState.set('asking');

    this.speakKnowledgeCheckText(
      question.question,

      () => {
        if (!this.knowledgeCheckOpen()) {
          return;
        }

        this.knowledgeCheckState.set('waiting-for-answer');
      },
    );
  }

  replayKnowledgeCheckQuestion(): void {
    if (
      !this.knowledgeCheckOpen() ||
      this.knowledgeCheckSpeaking() ||
      this.knowledgeCheckState() !== 'waiting-for-answer'
    ) {
      return;
    }

    this.askKnowledgeCheckQuestion();
  }

  readKnowledgeCheckHint(): void {
    const hint = this.knowledgeCheckQuestion()?.hint?.trim();

    if (
      !hint ||
      !this.knowledgeCheckOpen() ||
      this.knowledgeCheckSpeaking() ||
      this.knowledgeCheckState() !== 'waiting-for-answer'
    ) {
      return;
    }

    this.speakKnowledgeCheckText(`Here is a hint. ${hint}`);
  }

  toggleKnowledgeCheckMicrophone(): void {
    if (!this.knowledgeCheckOpen() || this.knowledgeCheckSpeaking()) {
      return;
    }

    if (this.knowledgeCheckState() === 'listening') {
      this.studentSpeech.finish();

      return;
    }

    if (!this.studentSpeech.supported() || this.knowledgeCheckState() !== 'waiting-for-answer') {
      return;
    }

    this.knowledgeCheckError.set('');

    this.knowledgeCheckTranscript.set('');

    const operation = this.knowledgeCheckOperation;

    this.knowledgeCheckState.set('listening');

    const started = this.studentSpeech.start(
      (transcript) => {
        if (!this.isKnowledgeCheckSessionValid(operation)) {
          return;
        }

        this.knowledgeCheckTranscript.set(transcript.trim().slice(0, 4000));
      },

      (outcome) => {
        if (!this.isKnowledgeCheckSessionValid(operation)) {
          return;
        }

        this.knowledgeCheckState.set('waiting-for-answer');

        if (outcome === 'error') {
          this.knowledgeCheckError.set(
            this.studentSpeech.error() || 'Unable to recognize your answer.',
          );
        } else if (outcome === 'empty') {
          this.knowledgeCheckError.set('No speech was detected. Try again or type your answer.');
        }
      },
    );

    if (!started) {
      this.knowledgeCheckState.set('waiting-for-answer');

      this.knowledgeCheckError.set(this.studentSpeech.error() || 'Unable to start the microphone.');
    }
  }

  async submitKnowledgeCheckAnswer(studentAnswer: string): Promise<void> {
    const context = this.knowledgeCheckContext;

    const question = this.knowledgeCheckQuestion();

    const answer = studentAnswer.trim();

    const state = this.knowledgeCheckState();

    if (
      !this.knowledgeCheckOpen() ||
      !context ||
      !question ||
      this.knowledgeCheckEvaluation() !== null ||
      this.knowledgeCheckSpeaking() ||
      !answer ||
      answer.length > 4000 ||
      (state !== 'waiting-for-answer' && state !== 'error')
    ) {
      return;
    }

    const operation = ++this.knowledgeCheckOperation;

    this.studentSpeech.stop();

    this.stopKnowledgeCheckNarration();

    this.knowledgeCheckError.set('');

    this.knowledgeCheckVoiceError.set('');

    this.knowledgeCheckState.set('evaluating');

    try {
      const evaluation = await firstValueFrom(
        this.knowledgeCheckApi.evaluateAnswer(
          context.lessonId,

          context.stepId,

          question.questionId,

          studentAnswer,
        ),
      );

      if (!this.isKnowledgeCheckSessionValid(operation)) {
        return;
      }

      if (
        evaluation.lessonId !== context.lessonId ||
        evaluation.stepId !== context.stepId ||
        evaluation.questionId !== question.questionId ||
        !['CORRECT', 'PARTIALLY_CORRECT', 'INCORRECT'].includes(evaluation.assessment)
      ) {
        throw new Error('Invalid knowledge check evaluation.');
      }

      this.knowledgeCheckEvaluation.set(evaluation);

      const attempt: KnowledgeCheckAttempt = {
        attemptNumber: this.knowledgeCheckAttemptNumber(),

        studentAnswer: answer,

        evaluation,

        answeredAt: new Date().toISOString(),
      };

      this.knowledgeCheckAttempts.update((attempts) => [...attempts, attempt]);

      this.explainKnowledgeCheckEvaluation();
    } catch {
      if (!this.isKnowledgeCheckSessionValid(operation)) {
        return;
      }

      this.knowledgeCheckState.set('error');

      this.knowledgeCheckError.set('Unable to evaluate your answer. Please submit it again.');
    }
  }
  private explainKnowledgeCheckEvaluation(): void {
    const evaluation = this.knowledgeCheckEvaluation();

    if (!evaluation || !this.knowledgeCheckOpen()) {
      return;
    }

    const explanation = [
      evaluation.feedback,

      evaluation.correctExplanation,

      evaluation.encouragement,
    ]

      .filter((value) => typeof value === 'string' && value.trim().length > 0)

      .map((value) => value.trim())

      .join(' ');

    this.knowledgeCheckState.set('explaining');

    this.speakKnowledgeCheckText(
      explanation,

      () => {
        if (!this.knowledgeCheckOpen()) {
          return;
        }

        this.knowledgeCheckState.set('feedback');
      },
    );
  }
  replayKnowledgeCheckFeedback(): void {
    if (
      !this.knowledgeCheckOpen() ||
      this.knowledgeCheckSpeaking() ||
      this.knowledgeCheckState() !== 'feedback'
    ) {
      return;
    }

    this.explainKnowledgeCheckEvaluation();
  }

  retryKnowledgeCheck(): void {
    const evaluation = this.knowledgeCheckEvaluation();

    if (
      !this.knowledgeCheckOpen() ||
      this.knowledgeCheckState() !== 'feedback' ||
      this.knowledgeCheckSpeaking() ||
      this.knowledgeCheckAttemptNumber() >= 3 ||
      !evaluation?.retryRecommended ||
      !this.knowledgeCheckQuestion()
    ) {
      return;
    }

    ++this.knowledgeCheckOperation;

    this.studentSpeech.stop();

    this.stopKnowledgeCheckNarration();

    this.knowledgeCheckEvaluation.set(null);

    this.knowledgeCheckError.set('');

    this.knowledgeCheckVoiceError.set('');

    this.knowledgeCheckTranscript.set('');

    this.knowledgeCheckAttemptNumber.update((attempt) => attempt + 1);

    this.askKnowledgeCheckQuestion();
  }

  continueAfterKnowledgeCheck(): void {
    if (
      !this.knowledgeCheckEvaluation() ||
      (this.knowledgeCheckState() !== 'feedback' && this.knowledgeCheckState() !== 'explaining')
    ) {
      return;
    }

    this.finishKnowledgeCheck(false);
  }
  skipKnowledgeCheck(): void {
    this.finishKnowledgeCheck(true);
  }

  readonly detailedTheoryDisabled = computed(() => {
    const state = this.playbackState();

    return (
      !this.currentStep() ||
      this.lessonLoading() ||
      this.liveModeEnabled() ||
      this.liveModeLoading() ||
      this.askIshOpen() ||
      state === 'listening' ||
      state === 'answering' ||
      state === 'waiting-for-student'
    );
  });

  readonly theoryTeachingEnabled = computed(() => {
    return (
      this.detailedTheoryOpen() &&
      this.teacherVoice.supported() &&
      !this.liveModeEnabled() &&
      !this.liveModeLoading()
    );
  });

  readonly generatedWhiteboardActions = computed<WhiteboardAction[]>(() => {
    const step = this.currentStep();

    const visual = this.currentVisualSpec();

    if (!step || visual?.type !== 'whiteboard') {
      return [];
    }

    return toWhiteboardActions(step.id, visual.actions);
  });

  readonly hasGeneratedWhiteboard = computed(() => {
    return (
      this.currentVisualSpec()?.type === 'whiteboard' &&
      this.generatedWhiteboardActions().length > 0
    );
  });

  readonly liveWhiteboardActive = computed(
    () =>
      this.teachingPhase() === 'CONCEPT' &&
      this.streamKey() === `${this.lessonId()}:${this.currentStepIndex()}` &&
      this.currentVisualSpec()?.type === 'whiteboard',
  );

  readonly liveWhiteboardActions = computed<WhiteboardAction[]>(() => {
    const step = this.currentStep();
    if (!step || !this.liveWhiteboardActive()) return [];
    const actions = this.streamSentences().flatMap((sentence) =>
      Array.isArray(sentence.whiteboardActions)
        ? sentence.whiteboardActions.slice(0, 4).map((action, actionOrder) => ({
            ...action,
            sentenceIndex: sentence.sentenceIndex,
            actionOrder,
          }))
        : [],
    );
    return toWhiteboardActions(step.id, actions);
  });

  readonly classroomWhiteboardActions = computed<WhiteboardAction[]>(() => {
    if (this.liveWhiteboardActive()) return this.liveWhiteboardActions();
    if (this.hasGeneratedWhiteboard()) {
      return this.generatedWhiteboardActions();
    }

    return this.whiteboardActions();
  });

  readonly classroomWhiteboardLoading = computed(() => {
    return (
      !this.liveWhiteboardActive() && !this.hasGeneratedWhiteboard() && this.whiteboardLoading()
    );
  });

  readonly classroomWhiteboardError = computed(() => {
    return this.liveWhiteboardActive() || this.hasGeneratedWhiteboard()
      ? ''
      : this.whiteboardError();
  });

  readonly classroomCode = computed(() => {
    const visual = this.currentVisualSpec();

    if (visual?.type === 'code' && visual.code?.trim()) {
      return visual.code;
    }

    if (this.usesLegacyCodeWorkspace()) {
      return this.visibleCode();
    }

    return '';
  });

  readonly classroomCodeLanguage = computed<CodeLanguage>(() => {
    const visual = this.currentVisualSpec();

    const language =
      (visual?.type === 'code' ? visual.language : this.activeCodeExample()?.language)
        ?.trim()
        .toLowerCase() ?? 'plaintext';

    switch (language) {
      case 'java':
        return 'java';

      case 'python':
      case 'py':
        return 'python';

      case 'javascript':
      case 'js':
        return 'javascript';

      case 'typescript':
      case 'ts':
        return 'typescript';

      case 'sql':
        return 'sql';

      default:
        return 'plaintext';
    }
  });

  readonly lessonService = inject(LessonService);
  readonly lessonLoading = signal(true);
  readonly lessonError = signal('');
  readonly classroomPreparationRequired = signal(false);
  readonly teacherVoice = inject(TeacherVoice);

  private readonly voiceHasStarted = signal(false);

  readonly voiceLoadingMessage = computed(() => {
    if (this.lessonLoading() || this.liveModeEnabled() || this.liveModeLoading()) {
      return '';
    }
    if (!this.classroomPreferencesLoaded()) {
      return 'Loading voice controls...';
    }
    if (
      !this.voiceHasStarted() &&
      this.teacherVoice.preparingAudio() &&
      !this.teacherVoice.paused()
    ) {
      return "Preparing Ish's voice...";
    }
    return '';
  });

  readonly studentSpeech = inject(StudentSpeech);
  readonly visualTimelineIndex = signal(-1);
  readonly geminiLive = inject(GeminiLive);
  readonly liveModeEnabled = signal(false);
  readonly liveModeLoading = signal(false);
  private readonly autoStartedLessons = new Set<number>();
  readonly autoStartTeaching = signal(true);
  readonly liveModeError = signal('');
  private historyRequestId = 0;
  private workspaceRequestId = 0;
  private codeRequestId = 0;
  private whiteboardRequestVersion = 0;
  private classroomLoadVersion = 0;
  private livePendingQuestion = '';
  private livePendingAnswer = '';
  private liveTurnSequence = 0;

  private readonly liveSaveInProgress = new Set<number>();
  private readonly liveSavedTurns = new Set<number>();

  readonly visualNarrationIndex = signal(-1);
  private readonly liveCaptionContainer =
    viewChild<ElementRef<HTMLDivElement>>('liveCaptionContainer');

  readonly visualNarrationEvents = computed<ClassroomVisualNarrationEvent[]>(() => {
    const visual = this.currentVisualSpec();

    if (!visual || visual.type === 'none') {
      return [];
    }

    const generatedEvents = visual.teachingEvents;

    if (Array.isArray(generatedEvents)) {
      const usedIndexes = new Set<number>();

      const events: ClassroomVisualNarrationEvent[] = [];

      for (const event of generatedEvents) {
        if (
          !event ||
          !Number.isInteger(event.sentenceIndex) ||
          event.sentenceIndex < 0 ||
          typeof event.narration !== 'string' ||
          !event.narration.trim() ||
          usedIndexes.has(event.sentenceIndex)
        ) {
          continue;
        }

        usedIndexes.add(event.sentenceIndex);

        events.push({
          text: event.narration.trim(),

          highlightLine: event.startLine ?? null,

          sentenceIndex: event.sentenceIndex,
        });
      }

      if (events.length > 0) {
        return events.sort((a, b) => a.sentenceIndex - b.sentenceIndex);
      }
    }

    if (visual.type === 'whiteboard') {
      return [];
    }

    const events: ClassroomVisualNarrationEvent[] = [];

    const addEvent = (text: string): void => {
      if (!text.trim()) {
        return;
      }

      events.push({
        text: text.trim(),

        highlightLine: null,

        sentenceIndex: events.length,
      });
    };

    switch (visual.type) {
      case 'diagram':
      case 'flowchart':
        addEvent(visual.description?.trim() || `Let us examine ${visual.title || 'this diagram'}.`);

        for (const node of visual.nodes ?? []) {
          addEvent(node.description?.trim() || `This part represents ${node.label}.`);
        }

        break;

      case 'equation':
        addEvent(visual.description?.trim() || 'Let us examine this equation.');

        for (const step of visual.equationSteps ?? []) {
          if (step.explanation) {
            addEvent(step.explanation);
          }
        }

        break;

      case 'code':
        addEvent(visual.description?.trim() || 'Let us examine this code example.');

        break;

      default:
        addEvent(
          visual.description?.trim() || `Let us examine ${visual.title || 'this illustration'}.`,
        );

        break;
    }

    return events;
  });

  readonly classroomVisualCue = computed(() => {
    if (this.teachingPhase() === 'VISUAL') {
      const position = this.visualNarrationIndex();

      const event = this.visualNarrationEvents()[position];

      return event?.sentenceIndex ?? -1;
    }

    if (this.currentVisualSpec()?.type === 'code') {
      return -1;
    }

    return this.visualCue();
  });

  readonly classroomWhiteboardSentenceIndex = computed(() => {
    if (this.liveWhiteboardActive()) return this.lastTeachingSentenceIndex();
    if (!this.hasGeneratedWhiteboard()) {
      return this.synchronizedSentenceIndex();
    }

    const events = this.visualNarrationEvents();

    if (events.length > 0) {
      if (this.teachingPhase() !== 'VISUAL') {
        return -1;
      }

      const position = this.visualNarrationIndex();

      return events[position]?.sentenceIndex ?? -1;
    }

    return this.visualTimelineIndex();
  });

  readonly classroomWhiteboardPlaybackStatus = computed<
    'idle' | 'teaching' | 'paused' | 'answering'
  >(() => {
    switch (this.playbackState()) {
      case 'teaching':
        return 'teaching';

      case 'paused':
      case 'waiting-for-student':
      case 'listening':
        return 'paused';

      case 'answering':
        return 'answering';

      default:
        return 'idle';
    }
  });

  private readonly geminiLiveApi = inject(GeminiLiveApi);

  private readonly studentQuestionApi = inject(StudentQuestionApiService);

  private readonly teachingScripts = inject(TeachingScriptService);

  private readonly workspaceService = inject(ClassroomWorkspaceService);

  private readonly lessonCodeApi = inject(LessonCodeApiService);

  private readonly whiteboardApi = inject(LessonWhiteboardApiService);

  readonly questionLoading = signal(false);
  readonly questionError = signal('');

  readonly workspaceLoading = signal(false);
  readonly workspaceError = signal('');

  readonly codeLoading = signal(false);
  readonly codeError = signal('');

  private destroyed = false;

  private readonly playback = new ClassroomPlayback();
  private get operationId(): number {
    return this.playback.operationId;
  }
  private set operationId(value: number) {
    this.playback.operationId = value;
  }

  private scrollToActiveCaption(): void {
    const container = this.liveCaptionContainer()?.nativeElement;

    if (!container) {
      return;
    }

    if (this.playbackState() !== 'teaching') {
      return;
    }

    const sentenceIndex = this.activeCaptionSentenceIndex();

    const wordIndex = this.activeCaptionWordIndex();

    if (sentenceIndex < 0) {
      return;
    }

    const sentences = container.querySelectorAll<HTMLElement>('.caption-sentence');

    const sentence = sentences.item(sentenceIndex);

    if (!sentence) {
      return;
    }

    const words = sentence.querySelectorAll<HTMLElement>('.caption-word');

    const target = wordIndex >= 0 ? (words.item(wordIndex) ?? sentence) : sentence;

    const containerRect = container.getBoundingClientRect();

    const targetRect = target.getBoundingClientRect();

    const targetCenter =
      targetRect.top - containerRect.top + container.scrollTop + targetRect.height / 2;

    const desiredScrollTop = targetCenter - container.clientHeight / 2;

    const maxScrollTop = Math.max(0, container.scrollHeight - container.clientHeight);

    const nextScrollTop = Math.max(0, Math.min(desiredScrollTop, maxScrollTop));

    const difference = Math.abs(container.scrollTop - nextScrollTop);

    // Follow the actual spoken sentence in the outer presentation as well.
    const rect = container.getBoundingClientRect();
    const viewportBottom = window.innerHeight - 160;
    if (rect.top < 0 || rect.top > viewportBottom || rect.bottom < 0) {
      container.scrollIntoView({ block: 'center', behavior: 'instant' });
    }

    if (difference < 12) {
      return;
    }

    container.scrollTo({
      top: nextScrollTop,
      behavior: 'instant',
    });
  }

  readonly notesOpen = signal(false);

  readonly askIshOpen = signal(false);

  readonly askIshExpanded = signal(false);

  readonly answerSentences = this.playback.sentences;
  readonly answerSentenceIndex = this.playback.sentenceIndex;
  readonly answerPaused = this.playback.paused;

  readonly currentAnswerSentence = computed(() => {
    const sentences = this.answerSentences();
    const index = this.answerSentenceIndex();

    return index >= 0 ? (sentences[index] ?? '') : '';
  });

  toggleAskIshSize(): void {
    this.askIshExpanded.update((value) => !value);
  }

  pauseAnswer(): void {
    if (this.playbackState() !== 'answering' || this.answerPaused()) {
      return;
    }

    this.teacherVoice.pause();
    this.answerPaused.set(true);
  }

  resumeAnswer(): void {
    if (this.playbackState() !== 'answering' || !this.answerPaused()) {
      return;
    }

    this.teacherVoice.resume();
    this.answerPaused.set(false);
    this.playback.resumeQueue();
  }

  private startVisualNarration(fromEventIndex = 0): void {
    const events = this.visualNarrationEvents();

    if (!events.length || !this.teacherVoice.supported()) {
      this.finishVisualNarration();

      return;
    }

    const operation = ++this.operationId;

    this.studentSpeech.stop();

    this.teacherVoice.stop();

    const startIndex = Math.max(
      0,

      Math.min(fromEventIndex, events.length - 1),
    );

    this.checkpoint = null;

    this.teachingPhase.set('VISUAL');

    this.visualNarrationIndex.set(startIndex - 1);

    this.activeTeachingEvent.set(null);

    this.playbackState.set('teaching');

    this.teacherVoice.speakSentences(
      events.slice(startIndex).map((event) => event.text),

      (reason) => {
        if (this.destroyed || operation !== this.operationId) {
          return;
        }

        if (reason !== 'completed') {
          this.playbackState.set('idle');

          return;
        }

        this.visualNarrationIndex.set(events.length - 1);

        this.finishVisualNarration();
      },

      (relativeIndex) => {
        if (this.destroyed || operation !== this.operationId) {
          return;
        }

        const absoluteIndex = startIndex + relativeIndex;

        if (absoluteIndex < 0 || absoluteIndex >= events.length) {
          return;
        }

        this.visualNarrationIndex.set(absoluteIndex);
      },
    );
  }

  private async completeLiveConversationTurn(): Promise<void> {
    if (this.destroyed || !this.liveModeEnabled()) {
      return;
    }

    const lessonId = this.lessonId();
    const stepIndex = this.currentStepIndex();

    const question = this.liveStudentTranscript().trim();

    const answer = this.liveTeacherTranscript().trim();

    // A teaching response may not have a student question.
    if (!question || !answer) {
      this.playbackState.set('waiting-for-student');
      this.liveQuestionCheckpointSaved = false;
      return;
    }

    // Allocate a separate ID for each completed turn.
    const turnId = ++this.liveTurnSequence;

    if (this.liveSaveInProgress.has(turnId) || this.liveSavedTurns.has(turnId)) {
      return;
    }

    this.liveSaveInProgress.add(turnId);

    // Clear the captured transcripts before another turn
    // starts. Keep the local copies for the API request.
    this.liveStudentTranscript.set('');
    this.liveTeacherTranscript.set('');

    this.liveQuestionCheckpointSaved = false;

    this.playbackState.set('waiting-for-student');

    this.questionError.set('');

    try {
      const saved = await firstValueFrom(
        this.studentQuestionApi.saveLiveQuestion(lessonId, stepIndex, question, answer),
      );

      this.liveSavedTurns.add(turnId);

      // The student may have navigated away while
      // Spring Boot was saving the conversation.
      if (this.destroyed || this.lessonId() !== lessonId) {
        return;
      }

      // A completed API response confirms that the
      // question and answer were saved.
      this.messages.update((messages) => [
        ...messages,
        {
          role: 'student',
          content: saved.question,
        },
        {
          role: 'teacher',
          content: saved.answer,
        },
      ]);
    } catch (error) {
      if (!this.destroyed && this.lessonId() === lessonId) {
        this.questionError.set(
          'Ish answered your question, but the conversation could not be saved.',
        );
        this.messages.update((messages) => [
          ...messages,
          {
            role: 'student',
            content: question,
          },
          {
            role: 'teacher',
            content: answer,
          },
        ]);
      }
    } finally {
      this.liveSaveInProgress.delete(turnId);
    }
  }

  stopAnswer(): void {
    if (this.playbackState() !== 'answering') {
      return;
    }

    ++this.operationId;

    this.teacherVoice.stop();

    this.answerPaused.set(false);
    this.questionLoading.set(false);
    this.playbackState.set('waiting-for-student');
  }

  openAskIsh(): void {
    if (this.askIshOpen()) {
      return;
    }

    const state = this.playbackState();
    if (state === 'teaching' || state === 'paused') {
      this.preserveCheckpoint(this.captureCheckpoint());

      ++this.operationId;
      this.cancelLiveCode();
      this.teacherVoice.stop();
      this.activeTeachingEvent.set(null);

      this.playbackState.set('waiting-for-student');
    }

    this.askIshOpen.set(true);
  }

  closeAskIsh(): void {
    if (this.playbackState() === 'listening' || this.playbackState() === 'answering') {
      return;
    }

    this.askIshOpen.set(false);
  }

  continueFromAskIsh(): void {
    if (this.playbackState() === 'waiting-for-student') {
      this.continueTeaching();
    }

    this.askIshOpen.set(false);
  }

  toggleNotes(): void {
    this.notesOpen.update((open) => !open);
  }

  closeNotes(): void {
    this.notesOpen.set(false);
  }

  readonly lessonId = toSignal(
    this.route.paramMap.pipe(map((params) => Number(params.get('lessonId')))),
    {
      initialValue: Number(this.route.snapshot.paramMap.get('lessonId')),
    },
  );

  readonly lesson = computed(() => this.lessonService.getLesson(this.lessonId()));

  readonly currentStepIndex = signal(
    this.lessonService.getProgress(this.lessonId())?.stepIndex ?? 0,
  );

  readonly currentStep = computed(() => this.lesson()?.steps[this.currentStepIndex()] ?? null);

  readonly currentVisualSpec = computed(() => this.currentStep()?.visualSpec ?? null);

  readonly isLastStep = computed(() => {
    const lesson = this.lesson();

    return lesson ? this.currentStepIndex() >= lesson.steps.length - 1 : false;
  });

  readonly isCompleted = computed(
    () => this.lessonService.getProgress(this.lessonId())?.completed ?? false,
  );

  readonly progress = computed(() => this.lessonService.getProgressPercentage(this.lessonId()));

  readonly workspaceConfig = signal<LessonWorkspaceConfig | null>(null);

  readonly hasGeneratedCodeVisual = computed(() => {
    const visual = this.currentVisualSpec();

    return visual?.type === 'code' && !!visual.code?.trim();
  });

  readonly hasGeneratedVisualNarration = computed(() => {
    const visual = this.currentVisualSpec();

    return (
      Array.isArray(visual?.teachingEvents) &&
      visual.teachingEvents.some(
        (event) =>
          Number.isInteger(event.sentenceIndex) &&
          typeof event.narration === 'string' &&
          event.narration.trim().length > 0,
      )
    );
  });

  readonly effectiveWorkspaceConfig = computed<LessonWorkspaceConfig | null>(() => {
    const config = this.workspaceConfig();

    const visual = this.currentVisualSpec();

    if (!config) {
      return null;
    }

    if (!visual || visual.type === 'none') {
      return config;
    }

    switch (visual.type) {
      case 'whiteboard':
        return {
          ...config,

          workspaceType: 'WHITEBOARD',

          studentCanEdit: false,
        };

      case 'code':
        if (!visual.code?.trim()) {
          return config;
        }

        return {
          ...config,

          workspaceType: 'CODE',
        };

      case 'diagram':
      case 'flowchart':
      case 'graph':
      case 'equation':
      case 'image':
      case 'table':
      case 'chart':
      case 'timeline':
        return {
          ...config,

          workspaceType: 'DIAGRAM',

          studentCanEdit: false,
        };

      default:
        return config;
    }
  });

  readonly usesLegacyCodeWorkspace = computed(() => {
    return (
      this.effectiveWorkspaceConfig()?.workspaceType === 'CODE' && !this.hasGeneratedCodeVisual()
    );
  });

  readonly usesWhiteboardWorkspace = computed(() => {
    return this.effectiveWorkspaceConfig()?.workspaceType === 'WHITEBOARD';
  });

  readonly activeCodeExample = signal<LessonCodeExample | null>(null);

  readonly codeNarrationIndex = signal(-1);
  private readonly spokenCodeIndex = signal(-1);

  readonly codeNarrationEvents = computed<CodeTeachingEvent[]>(() => {
    const example = this.activeCodeExample();

    if (!example?.teachingEvents?.length) {
      return [];
    }

    return [...example.teachingEvents].sort((a, b) => a.sentenceIndex - b.sentenceIndex);
  });

  readonly hasGeneratedCodeNarration = computed(() => this.codeNarrationEvents().length > 0);

  private readonly studentPracticeLanguageSelections = signal<Record<string, CodeLanguage>>({});

  private readonly studentPracticeStepKey = computed(() => {
    const lessonId = this.lessonId();

    const stepId = this.currentStep()?.id;

    if (lessonId <= 0 || stepId == null) {
      return null;
    }

    return `${lessonId}:${stepId}`;
  });

  readonly studentPracticeKey = computed(() => {
    const stepKey = this.studentPracticeStepKey();

    if (!stepKey) {
      return null;
    }

    return `${stepKey}:${this.studentPracticeLanguage()}`;
  });

  onStudentPracticeLanguageChanged(language: CodeLanguage): void {
    if (this.destroyed || !this.studentPracticeAvailable()) {
      return;
    }

    const supportedLanguages: readonly CodeLanguage[] = [
      'java',
      'python',
      'javascript',
      'typescript',
      'sql',
      'plaintext',
    ];

    if (!supportedLanguages.includes(language)) {
      return;
    }

    const stepKey = this.studentPracticeStepKey();

    if (!stepKey) {
      return;
    }

    if (language === this.studentPracticeLanguage()) {
      return;
    }

    this.studentPracticeLanguageSelections.update((selections) => ({
      ...selections,

      [stepKey]: language,
    }));
  }

  readonly originalPracticeCode = computed(() => {
    const selectedLanguage = this.studentPracticeLanguage();

    const teachingLanguage = this.classroomCodeLanguage();

    if (selectedLanguage !== teachingLanguage) {
      return '';
    }

    const visual = this.currentVisualSpec();

    if (visual?.type === 'code' && visual.code?.trim()) {
      return visual.code;
    }

    if (this.usesLegacyCodeWorkspace() && !this.codeLoading()) {
      return this.liveCodeLines()
        .map((line) => line.code)
        .join('\n');
    }

    return '';
  });

  readonly studentPracticeCode = computed(() => {
    if (this.codingPracticeMode() === 'AI_EXERCISE') {
      const exercise = this.codingPracticeExercise();

      if (exercise) {
        return this.codingExerciseDrafts()[exercise.exerciseId] ?? exercise.starterCode;
      }
    }

    const key = this.studentPracticeKey();

    if (!key) {
      return '';
    }

    return this.studentPracticeDrafts()[key] ?? this.originalPracticeCode();
  });

  readonly studentPracticeModified = computed(() => {
    if (this.codingPracticeMode() === 'AI_EXERCISE') {
      const exercise = this.codingPracticeExercise();

      if (exercise) {
        return this.studentPracticeCode() !== exercise.starterCode;
      }
    }

    return this.studentPracticeCode() !== this.originalPracticeCode();
  });

  readonly studentPracticeAvailable = computed(() => {
    return (
      this.currentStep() !== null &&
      !this.lessonLoading() &&
      !this.classroomPreparationRequired() &&
      this.isProgrammingLesson()
    );
  });

  readonly defaultStudentPracticeLanguage = computed<CodeLanguage>(() => {
    const teachingLanguage = this.classroomCodeLanguage();

    if (teachingLanguage !== 'plaintext') {
      return teachingLanguage;
    }

    const lesson = this.lesson();

    const context = [lesson?.subject ?? '', lesson?.title ?? ''].join(' ').toLowerCase();

    if (/\btypescript\b|\bangular\b/.test(context)) {
      return 'typescript';
    }

    if (/\bjavascript\b|\breact\b|\bnode\.?js\b/.test(context)) {
      return 'javascript';
    }

    if (/\bpython\b/.test(context)) {
      return 'python';
    }

    if (/\bsql\b|\boracle\b|\bdatabase\b/.test(context)) {
      return 'sql';
    }

    if (/\bjava\b|\bspring\b/.test(context)) {
      return 'java';
    }

    return 'plaintext';
  });

  readonly teachingPhase = signal<TeachingPhase>('CONCEPT');

  readonly visibleCode = signal('');
  readonly liveCodeLineIndex = signal(-1);
  readonly liveCodeTyping = signal(false);

  readonly studentPracticeLanguage = computed<CodeLanguage>(() => {
    const stepKey = this.studentPracticeStepKey();

    if (!stepKey) {
      return this.defaultStudentPracticeLanguage();
    }

    const selections = this.studentPracticeLanguageSelections();

    return selections[stepKey] ?? this.defaultStudentPracticeLanguage();
  });

  private beginLiveCodingWhenReady(): void {
    if (this.detailedTheoryOpen()) {
      return;
    }

    if (this.destroyed) {
      return;
    }

    if (!this.conceptFinished()) {
      return;
    }

    if (this.liveCodingStarted()) {
      return;
    }

    if (!this.usesLegacyCodeWorkspace()) {
      return;
    }

    if (this.codeLoading()) {
      return;
    }

    if (this.playbackState() !== 'idle') {
      return;
    }

    const sourceCode = this.activeCodeExample()?.sourceCode;

    if (!sourceCode?.trim()) {
      this.conceptFinished.set(false);

      this.advanceAfterTeaching();

      return;
    }

    this.liveCodingStarted.set(true);
    this.conceptFinished.set(false);
    this.startLiveCoding();
  }

  private finishVisualNarration(): void {
    this.playbackState.set('idle');
    this.activeTeachingEvent.set(null);
    if (this.usesLegacyCodeWorkspace()) {
      this.conceptFinished.set(true);
      this.beginLiveCodingWhenReady();
      return;
    }
    this.conceptFinished.set(false);
    this.advanceAfterTeaching();
  }

  readonly liveCodeLines = computed<LiveCodeLine[]>(() => {
    const source = this.activeCodeExample()?.sourceCode ?? '';

    if (!source) {
      return [];
    }

    return source.split(/\r?\n/).map((code, index) => ({
      lineNumber: index + 1,
      code,
      explanation: this.explainCodeLine(code, index + 1),
    }));
  });

  private liveCodeRunId = 0;
  private liveCodePaused = false;
  private liveCodeWaiters = new Set<() => void>();

  private explainCodeLine(code: string, lineNumber: number): string {
    const line = code.trim();

    if (!line) {
      return `We're leaving line ${lineNumber} blank to keep our code readable.`;
    }

    if (line.startsWith('//')) {
      return `This is a comment. TypeScript ignores comments when executing the program. ${line.slice(2).trim()}`;
    }

    const declaration = line.match(
      /^(const|let|var)\s+([A-Za-z_$][\w$]*)(?:\s*:\s*([^=;]+))?\s*(?:=\s*(.+?))?;?$/,
    );

    if (declaration) {
      const [, keyword, variable, type, value] = declaration;

      let explanation = `On line ${lineNumber}, we're declaring a variable named ${variable}. `;

      if (keyword === 'const') {
        explanation += `We use const because this variable cannot be reassigned. `;
      } else if (keyword === 'let') {
        explanation += `We use let because its value can be changed later. `;
      }

      if (type) {
        explanation += `The type annotation ${type.trim()} tells TypeScript what kind of value this variable accepts. `;
      }

      if (value) {
        explanation += `We initialize it with ${value.trim()}. `;
      }

      return explanation;
    }

    if (line.startsWith('function ')) {
      return `On line ${lineNumber}, we're defining a function. A function groups instructions so we can run them whenever they're needed.`;
    }

    if (line.startsWith('if ') || line.startsWith('if(')) {
      return `On line ${lineNumber}, we're adding a condition. The code inside this block runs only when the condition is true.`;
    }

    if (line.startsWith('return ')) {
      return `On line ${lineNumber}, return sends a value back to the code that called this function.`;
    }

    return `Let's look at line ${lineNumber}. We're writing ${line}. This is the next part of our program.`;
  }

  private waitForTyping(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.liveCodeWaiters.delete(cancel);
        resolve();
      }, ms);

      const cancel = () => {
        clearTimeout(timer);
        this.liveCodeWaiters.delete(cancel);
        resolve();
      };

      this.liveCodeWaiters.add(cancel);
    });
  }

  private cancelLiveCode(): void {
    ++this.liveCodeRunId;
    this.liveCodePaused = false;
    this.liveCodeTyping.set(false);

    for (const cancel of [...this.liveCodeWaiters]) {
      cancel();
    }
  }

  private async typeCodeLine(line: LiveCodeLine, runId: number): Promise<boolean> {
    this.liveCodeTyping.set(true);

    const existingLines = this.visibleCode().split('\n');
    const previousLines = this.liveCodeLines()
      .slice(0, line.lineNumber - 1)
      .map((previous) => previous.code);

    for (let charIndex = 1; charIndex <= line.code.length; charIndex++) {
      while (this.liveCodePaused && runId === this.liveCodeRunId && !this.destroyed) {
        await this.waitForTyping(50);
      }

      if (runId !== this.liveCodeRunId || this.destroyed) {
        return false;
      }

      this.visibleCode.set([...previousLines, line.code.slice(0, charIndex)].join('\n'));

      await this.waitForTyping(35);
    }

    if (runId !== this.liveCodeRunId || this.destroyed) {
      return false;
    }

    this.visibleCode.set([...previousLines, line.code].join('\n'));

    this.liveCodeTyping.set(false);
    return true;
  }

  onStudentCodeChanged(code: string): void {
    if (this.destroyed || !this.studentPracticeAvailable()) {
      return;
    }

    // ==========================================
    // SAVE AI EXERCISE DRAFT
    // ==========================================

    if (this.codingPracticeMode() === 'AI_EXERCISE') {
      const exercise = this.codingPracticeExercise();

      if (exercise) {
        this.codingExerciseDrafts.update((drafts) => ({
          ...drafts,

          [exercise.exerciseId]: code,
        }));

        return;
      }
    }

    // ==========================================
    // SAVE FREE PRACTICE DRAFT
    // ==========================================

    const key = this.studentPracticeKey();

    if (!key) {
      return;
    }

    this.studentPracticeDrafts.update((drafts) => ({
      ...drafts,

      [key]: code,
    }));
  }

  resetStudentPracticeCode(): void {
    if (this.destroyed || !this.studentPracticeAvailable()) {
      return;
    }

    // ==========================================
    // RESET AI EXERCISE CODE
    // ==========================================

    if (this.codingPracticeMode() === 'AI_EXERCISE') {
      const exercise = this.codingPracticeExercise();

      if (exercise) {
        this.codingExerciseDrafts.update((drafts) => {
          const updatedDrafts = {
            ...drafts,
          };

          delete updatedDrafts[exercise.exerciseId];

          return updatedDrafts;
        });

        return;
      }
    }

    // ==========================================
    // RESET FREE PRACTICE CODE
    // ==========================================

    const key = this.studentPracticeKey();

    if (!key) {
      return;
    }

    this.studentPracticeDrafts.update((drafts) => {
      const updatedDrafts = {
        ...drafts,
      };

      delete updatedDrafts[key];

      return updatedDrafts;
    });
  }

  onCodingPracticeModeChanged(mode: CodingPracticeMode): void {
    if (this.destroyed || !this.studentPracticeAvailable()) {
      return;
    }

    if (mode !== 'FREE_PRACTICE' && mode !== 'AI_EXERCISE') {
      return;
    }

    const key = this.studentPracticeKey();

    if (!key) {
      return;
    }

    this.codingPracticeModes.update((modes) => ({
      ...modes,

      [key]: mode,
    }));

    if (mode === 'AI_EXERCISE') {
      this.codingPracticeTab.set('PROBLEM');
    }
  }
  onCodingPracticeDifficultyChanged(difficulty: CodingPracticeDifficulty): void {
    if (this.destroyed || this.codingPracticeBusy()) {
      return;
    }

    if (difficulty !== 'BEGINNER' && difficulty !== 'INTERMEDIATE' && difficulty !== 'ADVANCED') {
      return;
    }

    this.codingPracticeDifficulty.set(difficulty);
  }

  onCodingPracticeTabChanged(tab: CodingPracticeExerciseTab): void {
    if (this.destroyed || !this.studentPracticeAvailable()) {
      return;
    }

    if (tab !== 'PROBLEM' && tab !== 'HINTS' && tab !== 'HISTORY') {
      return;
    }

    this.codingPracticeTab.set(tab);

    if (tab === 'HISTORY') {
      void this.loadCodingPracticeHistory(0);
    }
  }

  async generateCodingPracticeExercise(): Promise<void> {
    if (this.destroyed || !this.codingPracticeCanGenerate()) {
      return;
    }

    // ==========================================
    // CAPTURE REQUEST CONTEXT
    // ==========================================

    const lessonId = this.lessonId();

    const stepId = this.currentStep()?.id;

    const key = this.studentPracticeKey();

    const language = this.studentPracticeLanguage();

    const difficulty = this.codingPracticeDifficulty();

    if (
      lessonId <= 0 ||
      stepId == null ||
      stepId <= 0 ||
      !key ||
      !isCodingExerciseLanguage(language)
    ) {
      return;
    }

    const requestId = ++this.codingPracticeRequestId;

    // ==========================================
    // INITIALIZE REQUEST STATE
    // ==========================================

    this.codingPracticeRequestKey.set(key);

    this.codingPracticeRequestError.set('');

    this.codingPracticeRequestState.set('GENERATING');

    try {
      // ========================================
      // CALL SPRING BOOT API
      // ========================================

      const exercise = await this.codingPracticeApi.generateExercise(
        lessonId,

        stepId,

        {
          language,
          difficulty,
        },
      );

      // ========================================
      // IGNORE INVALIDATED REQUESTS
      // ========================================

      if (this.destroyed || requestId !== this.codingPracticeRequestId) {
        return;
      }

      // ========================================
      // VALIDATE RESPONSE CONTEXT
      // ========================================

      if (
        exercise.lessonId !== lessonId ||
        exercise.stepId !== stepId ||
        exercise.language !== language ||
        exercise.difficulty !== difficulty ||
        !Number.isSafeInteger(exercise.exerciseId) ||
        exercise.exerciseId <= 0
      ) {
        throw new Error('Unexpected coding exercise response.');
      }

      // ========================================
      // CACHE GENERATED EXERCISE
      // ========================================

      this.codingPracticeExercises.update((exercises) => ({
        ...exercises,

        [key]: exercise,
      }));

      // ========================================
      // INVALIDATE CACHED HISTORY
      // ========================================

      this.invalidateCodingPracticeHistory(`${lessonId}:${stepId}`);

      // ========================================
      // ACTIVATE ONLY IN THE ORIGINAL CONTEXT
      // ========================================

      if (this.studentPracticeKey() === key) {
        this.onCodingPracticeModeChanged('AI_EXERCISE');

        this.codingPracticeTab.set('PROBLEM');
      }

      this.codingPracticeRequestState.set('READY');
    } catch (error: unknown) {
      if (this.destroyed || requestId !== this.codingPracticeRequestId) {
        return;
      }

      this.codingPracticeRequestError.set(this.resolveCodingPracticeError(error));

      this.codingPracticeRequestState.set('ERROR');
    } finally {
      if (
        !this.destroyed &&
        requestId === this.codingPracticeRequestId &&
        this.codingPracticeRequestState() === 'GENERATING'
      ) {
        this.codingPracticeRequestState.set('IDLE');
      }
    }
  }
  async loadCodingPracticeHistory(page = 0): Promise<void> {
    if (this.destroyed || !this.studentPracticeAvailable()) {
      return;
    }

    if (!Number.isInteger(page) || page < 0) {
      return;
    }

    const lessonId = this.lessonId();

    const stepId = this.currentStep()?.id;

    const key = this.studentPracticeStepKey();

    if (lessonId <= 0 || stepId == null || stepId <= 0 || !key) {
      return;
    }

    const requestId = ++this.codingPracticeHistoryRequestId;

    this.codingPracticeHistoryLoadingKey.set(key);

    this.codingPracticeHistoryErrorKey.set(null);

    this.codingPracticeHistoryErrorMessage.set('');

    try {
      const response = await this.codingPracticeApi.getExerciseHistory(
        lessonId,

        stepId,

        {
          page,
          size: 10,
        },
      );

      if (this.destroyed || requestId !== this.codingPracticeHistoryRequestId) {
        return;
      }

      // ========================================
      // VALIDATE HISTORY CONTEXT
      // ========================================

      const invalidContext = response.content.some(
        (exercise) => exercise.lessonId !== lessonId || exercise.stepId !== stepId,
      );

      if (invalidContext) {
        throw new Error('Unexpected coding exercise history.');
      }

      this.codingPracticeHistoryPages.update((pages) => ({
        ...pages,

        [key]: response,
      }));
    } catch (error: unknown) {
      if (this.destroyed || requestId !== this.codingPracticeHistoryRequestId) {
        return;
      }

      this.codingPracticeHistoryErrorKey.set(key);

      this.codingPracticeHistoryErrorMessage.set(this.resolveCodingPracticeError(error));
    } finally {
      if (!this.destroyed && requestId === this.codingPracticeHistoryRequestId) {
        this.codingPracticeHistoryLoadingKey.set(null);
      }
    }
  }

  private invalidateCodingPracticeHistory(key: string): void {
    // Prevent an older history request from
    // restoring stale results.

    if (this.codingPracticeHistoryLoadingKey() === key) {
      ++this.codingPracticeHistoryRequestId;

      this.codingPracticeHistoryLoadingKey.set(null);
    }

    this.codingPracticeHistoryPages.update((pages) => {
      const updatedPages = {
        ...pages,
      };

      delete updatedPages[key];

      return updatedPages;
    });
  }

  previousCodingPracticeHistoryPage(): void {
    const history = this.codingPracticeHistory();

    if (!history || history.first || this.codingPracticeHistoryLoading()) {
      return;
    }

    void this.loadCodingPracticeHistory(history.page - 1);
  }

  nextCodingPracticeHistoryPage(): void {
    const history = this.codingPracticeHistory();

    if (!history || history.last || this.codingPracticeHistoryLoading()) {
      return;
    }

    void this.loadCodingPracticeHistory(history.page + 1);
  }

  async openCodingPracticeExercise(exerciseId: number): Promise<void> {
    if (
      this.destroyed ||
      !this.studentPracticeAvailable() ||
      this.codingPracticeBusy() ||
      !Number.isSafeInteger(exerciseId) ||
      exerciseId <= 0
    ) {
      return;
    }

    // ==========================================
    // CAPTURE CURRENT CONTEXT
    // ==========================================

    const lessonId = this.lessonId();

    const stepId = this.currentStep()?.id;

    const stepKey = this.studentPracticeStepKey();

    const requestKey = this.studentPracticeKey();

    if (lessonId <= 0 || stepId == null || stepId <= 0 || !stepKey || !requestKey) {
      return;
    }

    const requestId = ++this.codingPracticeRequestId;

    this.codingPracticeRequestKey.set(requestKey);

    this.codingPracticeRequestError.set('');

    this.codingPracticeRequestState.set('LOADING');

    try {
      // ========================================
      // RETRIEVE EXERCISE FROM BACKEND
      // ========================================

      const exercise = await this.codingPracticeApi.getExercise(exerciseId);

      if (this.destroyed || requestId !== this.codingPracticeRequestId) {
        return;
      }

      // ========================================
      // VALIDATE EXERCISE
      // ========================================

      if (
        exercise.exerciseId !== exerciseId ||
        exercise.lessonId !== lessonId ||
        exercise.stepId !== stepId ||
        !isCodingExerciseLanguage(exercise.language)
      ) {
        throw new Error('Exercise does not belong to this lesson step.');
      }

      const exerciseKey = `${stepKey}:${exercise.language}`;

      // ========================================
      // CACHE EXERCISE
      // ========================================

      this.codingPracticeExercises.update((exercises) => ({
        ...exercises,

        [exerciseKey]: exercise,
      }));

      // ========================================
      // ACTIVATE ONLY IF CONTEXT IS UNCHANGED
      // ========================================

      if (this.studentPracticeKey() === requestKey) {
        this.onStudentPracticeLanguageChanged(exercise.language);

        this.codingPracticeDifficulty.set(exercise.difficulty);

        this.onCodingPracticeModeChanged('AI_EXERCISE');

        this.codingPracticeTab.set('PROBLEM');

        this.codingPracticeRequestKey.set(exerciseKey);
      }

      this.codingPracticeRequestState.set('READY');
    } catch (error: unknown) {
      if (this.destroyed || requestId !== this.codingPracticeRequestId) {
        return;
      }

      this.codingPracticeRequestError.set(this.resolveCodingPracticeError(error));

      this.codingPracticeRequestState.set('ERROR');
    } finally {
      if (
        !this.destroyed &&
        requestId === this.codingPracticeRequestId &&
        this.codingPracticeRequestState() === 'LOADING'
      ) {
        this.codingPracticeRequestState.set('IDLE');
      }
    }
  }

  private resolveCodingPracticeError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      switch (error.status) {
        case 0:
          return 'Unable to connect to the server. ' + 'Please check your connection.';

        case 400:
          return (
            'The coding practice request is invalid. ' +
            'Please check the selected language and difficulty.'
          );

        case 401:
          return 'Your session may have expired. ' + 'Please sign in again.';

        case 403:
          return 'Coding practice is unavailable ' + 'for this lesson or account.';

        case 404:
          return 'The requested lesson or exercise ' + 'could not be found.';

        case 409:
          return 'An exercise generation request ' + 'is already in progress.';

        case 429:
          return 'Too many requests. ' + 'Please wait before generating another exercise.';

        case 502:
          return 'Ish could not generate a valid exercise. ' + 'Please try again.';

        case 503:
          return 'The AI service is temporarily unavailable. ' + 'Please try again later.';

        case 504:
          return (
            'Exercise generation took too long. ' +
            'Please check your exercise history before retrying.'
          );

        default:
          return 'Unable to complete the coding practice request. ' + 'Please try again.';
      }
    }

    return 'An unexpected coding practice error occurred. ' + 'Please try again.';
  }

  clearCodingPracticeError(): void {
    if (this.codingPracticeBusy()) {
      return;
    }

    if (this.codingPracticeRequestKey() !== this.studentPracticeKey()) {
      return;
    }

    this.codingPracticeRequestError.set('');

    this.codingPracticeRequestState.set('IDLE');
  }

  readonly whiteboardActions = signal<WhiteboardAction[]>([]);

  readonly whiteboardLoading = signal(false);
  readonly whiteboardError = signal('');

  startLiveCoding(fromLineIndex = 0): void {
    const lines = this.liveCodeLines();

    if (!lines.length || !this.teacherVoice.supported()) {
      return;
    }

    this.cancelLiveCode();
    this.teacherVoice.stop();

    const runId = this.liveCodeRunId;

    this.teachingPhase.set('LIVE_CODING');
    this.spokenCodeIndex.set(-1);
    this.liveCodePaused = false;
    this.playbackState.set('teaching');

    const events = this.codeNarrationEvents();

    if (events.length > 0) {
      const eventIndex = Math.max(
        0,
        Math.min(this.codeNarrationIndex() >= 0 ? this.codeNarrationIndex() : 0, events.length - 1),
      );

      const completedLines = this.codeLinesBeforeNarrationEvent(eventIndex);

      this.visibleCode.set(
        lines
          .slice(0, completedLines)
          .map((line) => line.code)
          .join('\n'),
      );

      this.codeNarrationIndex.set(eventIndex);
      this.liveCodeLineIndex.set(completedLines > 0 ? completedLines - 1 : -1);

      void this.teachCodeNarrationEvent(eventIndex, completedLines, runId);

      return;
    }

    // Existing narration remains available for older lessons.
    const startIndex = Math.max(0, Math.min(fromLineIndex, lines.length - 1));

    this.codeNarrationIndex.set(-1);

    this.visibleCode.set(
      lines
        .slice(0, startIndex)
        .map((line) => line.code)
        .join('\n'),
    );

    this.liveCodeLineIndex.set(startIndex);

    void this.teachCodeLine(startIndex, runId);
  }

  private async teachCodeNarrationEvent(
    eventIndex: number,
    completedLines: number,
    runId: number,
  ): Promise<void> {
    const events = this.codeNarrationEvents();
    const lines = this.liveCodeLines();

    if (this.destroyed || runId !== this.liveCodeRunId) {
      return;
    }

    if (eventIndex >= events.length) {
      // Type any remaining source lines that
      // were not covered by narration events.

      for (let i = completedLines; i < lines.length; i++) {
        if (this.destroyed || runId !== this.liveCodeRunId) {
          return;
        }

        const typed = await this.typeCodeLine(
          lines[i],

          runId,
        );

        if (!typed) {
          return;
        }
      }

      if (this.destroyed || runId !== this.liveCodeRunId) {
        return;
      }

      this.liveCodeTyping.set(false);

      this.codeNarrationIndex.set(-1);

      this.playbackState.set('idle');

      this.advanceAfterTeaching();

      return;
    }

    const event = events[eventIndex];

    this.codeNarrationIndex.set(eventIndex);

    // Type through the event's final referenced line.
    // An introduction with null line numbers does not type code.
    const targetLine =
      event.endLine == null
        ? completedLines
        : Math.max(completedLines, Math.min(event.endLine, lines.length));

    for (let i = completedLines; i < targetLine; i++) {
      if (this.destroyed || runId !== this.liveCodeRunId) {
        return;
      }

      this.liveCodeLineIndex.set(i);

      const typed = await this.typeCodeLine(lines[i], runId);

      if (!typed) {
        return;
      }
    }

    if (this.destroyed || runId !== this.liveCodeRunId) {
      return;
    }

    // Highlight the line the narration is explaining.
    this.liveCodeLineIndex.set(event.startLine != null ? event.startLine - 1 : -1);

    // Respect pause before starting another sentence.
    while (this.liveCodePaused) {
      if (this.destroyed || runId !== this.liveCodeRunId) {
        return;
      }

      await this.waitForTyping(50);
    }

    const speechCompleted = await new Promise<boolean>((resolve) => {
      this.teacherVoice.speakSentences(
        [event.narration],

        (reason) => {
          resolve(reason === 'completed');
        },

        () => {
          if (this.destroyed || runId !== this.liveCodeRunId) {
            return;
          }

          this.codeNarrationIndex.set(eventIndex);
          this.spokenCodeIndex.set(eventIndex);
        },
      );
    });

    if (this.destroyed || runId !== this.liveCodeRunId) {
      return;
    }

    if (!speechCompleted) {
      this.playbackState.set('paused');
      return;
    }

    while (this.liveCodePaused) {
      if (this.destroyed || runId !== this.liveCodeRunId) {
        return;
      }

      await this.waitForTyping(50);
    }

    await this.teachCodeNarrationEvent(eventIndex + 1, targetLine, runId);
  }

  private finishKnowledgeCheck(skipped: boolean): void {
    if (!this.knowledgeCheckOpen()) {
      return;
    }

    const context = this.knowledgeCheckContext;

    const checkpoint = this.knowledgeCheckCheckpoint;

    const shouldResume = this.knowledgeCheckResumeClassroom;

    const evaluation = this.knowledgeCheckEvaluation();

    const sameStep =
      context !== null &&
      context.lessonId === this.lessonId() &&
      context.stepId === this.currentStep()?.id &&
      context.stepIndex === this.currentStepIndex();

    // ==============================================
    // RECORD THE CHECK FOR THIS CLASSROOM SESSION
    // ==============================================

    if (context && sameStep) {
      const key = `${context.lessonId}:${context.stepId}`;

      if (context.trigger === 'automatic' || (!skipped && evaluation !== null)) {
        this.knowledgeCheckedSteps.add(key);
      }
    }

    if (sameStep && this.knowledgeCheckMode() === 'adaptive') {
      if (skipped || evaluation?.assessment !== 'CORRECT') {
        this.adaptiveNeedsPractice = true;
        this.adaptiveCheckDifficulty = 'BASIC';
      } else {
        const neededRetry = this.knowledgeCheckAttempts().length > 1;
        this.adaptiveNeedsPractice = neededRetry;
        this.adaptiveCheckDifficulty = neededRetry
          ? 'BASIC'
          : this.adaptiveCheckDifficulty === 'BASIC'
            ? 'INTERMEDIATE'
            : 'ADVANCED';
      }
    }

    this.knowledgeCheckState.set(skipped ? 'skipped' : 'completed');

    // Invalidates pending API and voice callbacks.

    this.resetKnowledgeCheckSession();

    if (this.destroyed || !context || !sameStep) {
      return;
    }

    // ==============================================
    // AUTOMATIC KNOWLEDGE CHECK COMPLETED
    // ==============================================

    if (context.trigger === 'automatic') {
      this.checkpoint = null;

      this.playbackState.set('idle');

      this.continueAfterCompletedTeaching();

      return;
    }

    // ==============================================
    // MANUAL KNOWLEDGE CHECK COMPLETED
    // ==============================================

    if (this.checkpointIsValid(checkpoint)) {
      this.checkpoint = checkpoint;

      if (shouldResume) {
        this.teacherVoice.unlockAudio();

        this.teacherVoice.startAudioFromUserGesture();

        this.resumeOrIdle();
      } else {
        this.playbackState.set('paused');
      }

      return;
    }

    this.checkpoint = null;

    this.playbackState.set('idle');
  }

  private async teachCodeLine(index: number, runId: number): Promise<void> {
    if (this.destroyed || runId !== this.liveCodeRunId) {
      return;
    }

    const lines = this.liveCodeLines();

    if (index >= lines.length) {
      this.liveCodeTyping.set(false);

      this.playbackState.set('idle');

      this.advanceAfterTeaching();

      return;
    }

    const line = lines[index];
    this.liveCodeLineIndex.set(index);
    this.playbackState.set('teaching');

    // Speech and typing start during the same teaching action.
    const typingPromise = this.typeCodeLine(line, runId);

    const speechPromise = new Promise<boolean>((resolve) => {
      if (!this.teacherVoice.supported()) {
        resolve(false);
        return;
      }
      this.teacherVoice.speakSentences(
        [line.explanation],
        (reason) => {
          resolve(reason === 'completed');
        },
        () => {
          if (!this.destroyed && runId === this.liveCodeRunId) {
            this.spokenCodeIndex.set(index);
          }
        },
      );
    });

    const [typingCompleted, speechCompleted] = await Promise.all([typingPromise, speechPromise]);

    if (!typingCompleted || runId !== this.liveCodeRunId || this.destroyed) {
      return;
    }

    if (!speechCompleted) {
      this.playbackState.set('paused');
      return;
    }

    if (this.destroyed || runId !== this.liveCodeRunId) {
      return;
    }

    while (this.liveCodePaused) {
      if (this.destroyed || runId !== this.liveCodeRunId) {
        return;
      }

      await this.waitForTyping(50);
    }

    await this.teachCodeLine(index + 1, runId);
  }

  readonly activeTeachingEvent = signal<TeachingEvent | null>(null);

  readonly teachingEvents = computed(
    () => this.teachingScripts.getScript(this.lessonId(), this.currentStepIndex())?.events ?? [],
  );

  readonly teachingSentences = computed(() => {
    if (this.streamKey() === `${this.lessonId()}:${this.currentStepIndex()}`)
      return this.streamSentences().map((item) => item.text);
    const events = this.teachingEvents();

    return events.length
      ? events.map((event) => event.sentence)
      : this.teacherVoice.splitSentences(this.currentStep()?.explanation ?? '');
  });

  readonly captionSentences = computed(() => this.teachingSentences());

  readonly captionWords = computed(
    () => this.currentStep()?.explanation.split(/\s+/).filter(Boolean) ?? [],
  );

  readonly captionOffset = signal(0);

  readonly lastTeachingSentenceIndex = signal(-1);

  readonly playbackState = this.playback.state;

  readonly answeringQuestion = computed(() => this.playbackState() === 'answering');

  readonly autoAdvance = signal(false);

  readonly question = signal('');
  readonly messages = signal<ClassroomMessage[]>([]);

  private checkpoint: TeachingCheckpoint | null = null;

  readonly highlightedSentenceIndex = computed(() => {
    const state = this.playbackState();
    if (this.teachingPhase() !== 'CONCEPT') {
      return -1;
    }

    if (state === 'paused') {
      return this.lastTeachingSentenceIndex();
    }

    if (state !== 'teaching') {
      return -1;
    }

    const index = this.teacherVoice.currentSentenceIndex();

    return index < 0 ? this.lastTeachingSentenceIndex() : this.captionOffset() + index;
  });

  readonly activeVisualAction = computed(
    () => this.activeTeachingEvent()?.visualAction ?? 'reset-visual',
  );

  readonly activeVisualValue = computed(() => this.activeTeachingEvent()?.value ?? 0);

  readonly activeCodeAction = computed(() => {
    const example = this.activeCodeExample();
    const sentenceIndex = this.synchronizedSentenceIndex();

    if (!example || sentenceIndex < 0) {
      return null;
    }

    return (
      [...example.actions]
        .filter((action) => action.sentenceIndex <= sentenceIndex)
        .sort((a, b) => b.sentenceIndex - a.sentenceIndex)[0] ?? null
    );
  });

  readonly diagramActions = computed<DiagramAction[]>(() => {
    const script = this.teachingScripts.getScript(this.lessonId(), this.currentStepIndex());

    const actions: DiagramAction[] = [];

    (script?.events ?? []).forEach((event, sentenceIndex) => {
      if (event.visualAction == null) {
        return;
      }

      actions.push({
        sentenceIndex,
        visualAction: event.visualAction,
        value: event.value ?? undefined,
      });
    });

    return actions;
  });

  readonly highlightedCodeLine = computed<number | null>(() => {
    const phase = this.teachingPhase();

    if (phase === 'VISUAL') {
      const index = this.visualNarrationIndex();

      if (index < 0) {
        return null;
      }

      return this.visualNarrationEvents()[index]?.highlightLine ?? null;
    }

    if (phase === 'LIVE_CODING') {
      const typingLineIndex = this.liveCodeLineIndex();

      // While typing, always follow the line being written.
      if (this.liveCodeTyping() && typingLineIndex >= 0) {
        return typingLineIndex + 1;
      }

      // During generated narration, follow the line
      // explicitly referenced by the teaching event.
      if (this.hasGeneratedCodeNarration()) {
        const index = this.codeNarrationIndex();

        if (index >= 0) {
          const line = this.codeNarrationEvents()[index]?.startLine;

          if (line != null && line > 0) {
            return line;
          }
        }
      }

      // Older lessons without generated narration.
      return typingLineIndex >= 0 ? typingLineIndex + 1 : null;
    }

    const action = this.activeCodeAction();

    return action?.actionType === 'HIGHLIGHT_LINES' ? action.startLine : null;
  });

  private readonly bookmarkAuth = inject(Auth);
  readonly teachingBookmarks = signal<
    Array<{ id: string; text: string; position: TeachingCheckpoint }>
  >([]);
  readonly bookmarkError = signal('');
  private bookmarkStorageKey(): string | null {
    const user = this.bookmarkAuth.currentUser();
    return user ? `mentora:bookmarks:v1:${user.id}:${this.lessonId()}` : null;
  }
  private loadTeachingBookmarks(): void {
    this.teachingBookmarks.set([]);
    this.bookmarkError.set('');
    try {
      const key = this.bookmarkStorageKey();
      const raw: unknown = key ? JSON.parse(localStorage.getItem(key) ?? '[]') : [];
      if (Array.isArray(raw))
        this.teachingBookmarks.set(
          raw
            .filter(
              (item) =>
                item &&
                typeof item.id === 'string' &&
                typeof item.text === 'string' &&
                item.position?.lessonId === this.lessonId() &&
                Number.isInteger(item.position.stepIndex) &&
                item.position.stepIndex >= 0 &&
                ['CONCEPT', 'VISUAL', 'LIVE_CODING'].includes(item.position.phase) &&
                ['sentenceIndex', 'codeLineIndex', 'visualEventIndex', 'codeNarrationIndex'].every(
                  (k) => Number.isInteger(item.position[k]) && item.position[k] >= 0,
                ),
            )
            .slice(0, 100),
        );
    } catch {
      this.bookmarkError.set('Saved bookmarks could not be loaded.');
    }
  }
  private saveTeachingBookmarks(items: ReturnType<typeof this.teachingBookmarks>): void {
    try {
      const key = this.bookmarkStorageKey();
      if (!key) return;
      localStorage.setItem(key, JSON.stringify(items));
      this.teachingBookmarks.set(items);
      this.bookmarkError.set('');
    } catch {
      this.bookmarkError.set('Bookmarks could not be saved on this device.');
    }
  }
  bookmarkTeachingSentence(): void {
    if (!this.playbackNavigationAllowed()) return;
    const position = this.captureCheckpoint();
    const text = this.displayedCaptionSentences()[this.activeCaptionSentenceIndex()];
    if (!position || !text) return;
    const items = this.teachingBookmarks();
    if (items.some((item) => JSON.stringify(item.position) === JSON.stringify(position))) return;
    if (items.length >= 100) {
      this.bookmarkError.set('Remove a bookmark before adding another.');
      return;
    }
    this.saveTeachingBookmarks([...items, { id: crypto.randomUUID(), text, position }]);
  }
  removeTeachingBookmark(id: string): void {
    this.saveTeachingBookmarks(this.teachingBookmarks().filter((item) => item.id !== id));
  }
  playTeachingBookmark(position: TeachingCheckpoint): void {
    if (!this.playbackNavigationAllowed() || !this.checkpointIsValid(position)) return;
    this.teacherVoice.unlockAudio();
    this.teacherVoice.startAudioFromUserGesture();
    this.stopSpeaking();
    this.checkpoint = position;
    this.resumeOrIdle();
  }
  requestAdaptiveExplanation(kind: 'simple' | 'example' | 'hint'): void {
    if (!this.playbackNavigationAllowed() || !this.currentStep() || this.question().trim()) return;
    const sentence =
      this.displayedCaptionSentences()[Math.max(0, this.activeCaptionSentenceIndex())] ?? '';
    const prompt =
      kind === 'simple'
        ? 'Explain this concept in simpler terms.'
        : kind === 'example'
          ? 'Give another practical example of this concept.'
          : 'Give me a hint or guiding question without revealing the solution.';
    this.question.set(`${prompt}${sentence ? ` Current explanation: ${sentence}` : ''}`);
    this.askQuestion();
  }

  private checkpointTimer: ReturnType<typeof setInterval> | null = null;
  private lastAutomaticCheckpoint = '';
  private practiceWorkspaceActive = signal(false);

  readonly playbackNavigationAllowed = computed(
    () =>
      !this.destroyed &&
      !this.lessonLoading() &&
      this.teacherVoice.supported() &&
      !this.liveModeEnabled() &&
      !this.liveModeLoading() &&
      !this.knowledgeCheckOpen() &&
      !this.detailedTheoryOpen() &&
      !this.askIshOpen() &&
      !this.questionLoading() &&
      !this.codingPracticeBusy() &&
      !this.practiceWorkspaceActive() &&
      ['idle', 'teaching', 'paused'].includes(this.playbackState()),
  );

  seekTeachingSentence(index: number): void {
    if (
      !this.playbackNavigationAllowed() ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= this.displayedCaptionSentences().length
    )
      return;
    const phase = this.teachingPhase();
    this.teacherVoice.unlockAudio();
    this.teacherVoice.startAudioFromUserGesture();
    if (
      phase === 'CONCEPT' &&
      this.streamKey() === `${this.lessonId()}:${this.currentStepIndex()}`
    ) {
      this.startSpeaking(index);
      return;
    }
    this.stopSpeaking();
    if (phase === 'VISUAL') {
      this.startVisualNarration(index);
    } else if (phase === 'LIVE_CODING') {
      this.codeNarrationIndex.set(index);
      this.startLiveCoding(index);
    } else {
      this.startSpeaking(index);
    }
  }

  replayTeachingSentence(): void {
    this.seekTeachingSentence(Math.max(0, this.activeCaptionSentenceIndex()));
  }

  constructor() {
    effect(() => {
      this.bookmarkAuth.currentUser();
      this.lessonId();
      untracked(() => this.loadTeachingBookmarks());
    });
    this.checkpointTimer = setInterval(() => {
      if (this.destroyed || this.playbackState() !== 'teaching' || this.liveModeEnabled()) return;
      const position = this.captureCheckpoint();
      if (!this.checkpointIsValid(position) || this.lessonLoading()) return;
      const key = JSON.stringify(position);
      if (key === this.lastAutomaticCheckpoint) return;
      this.persistTeachingCheckpoint(position);
      this.lastAutomaticCheckpoint = key;
    }, 15000);

    effect(() => {
      const lessonId = this.lessonId();

      untracked(() => {
        if (this.destroyed) {
          return;
        }

        void this.initializeClassroom(lessonId);
      });
    });

    effect(() => {
      const phase = this.teachingPhase();
      const state = this.playbackState();
      if (state !== 'teaching') return;
      requestAnimationFrame(() => {
        if (this.destroyed || this.playbackState() !== 'teaching' || this.teachingPhase() !== phase)
          return;
        const screen = this.classroomScreen()?.nativeElement;
        const target = screen?.querySelector<HTMLElement>(
          phase === 'CONCEPT' ? '.teacher-stage' : '.teaching-board',
        );
        target?.scrollIntoView({ block: 'start', behavior: 'instant' });
      });
    });

    effect(() => {
      const phase = this.teachingPhase();
      const sentenceIndex = this.activeCaptionSentenceIndex();
      const wordIndex = this.activeCaptionWordIndex();

      const state = this.playbackState();

      if (state !== 'teaching' || sentenceIndex < 0) {
        return;
      }

      requestAnimationFrame(() => {
        if (this.destroyed) {
          return;
        }

        if (
          this.teachingPhase() !== phase ||
          this.activeCaptionSentenceIndex() !== sentenceIndex ||
          this.activeCaptionWordIndex() !== wordIndex
        ) {
          return;
        }

        this.scrollToActiveCaption();
      });
    });

    effect(() => {
      const lessonId = this.lessonId();

      const stepId = this.currentStep()?.id;

      const config = this.effectiveWorkspaceConfig();

      const generatedCode = this.hasGeneratedCodeVisual();

      const generatedWhiteboard = this.hasGeneratedWhiteboard();

      const legacyCode = this.usesLegacyCodeWorkspace();

      const whiteboard = this.usesWhiteboardWorkspace();

      untracked(() => {
        if (this.destroyed) {
          return;
        }

        this.resetCodeWorkspace();

        this.resetWhiteboardWorkspace();

        if (lessonId <= 0 || stepId == null || !config) {
          return;
        }

        if (generatedWhiteboard) {
          return;
        }

        if (generatedCode) {
          return;
        }

        if (legacyCode) {
          void this.loadStepCode(lessonId, stepId);

          return;
        }

        if (whiteboard) {
          void this.loadStepWhiteboard(lessonId, stepId);

          return;
        }
      });
    });
  }

  private async initializeClassroom(lessonId: number, publicationCompleted = false): Promise<void> {
    const loadVersion = ++this.classroomLoadVersion;

    const isCurrent = (): boolean =>
      !this.destroyed && loadVersion === this.classroomLoadVersion && this.lessonId() === lessonId;
    this.disableLiveMode();

    this.stopSpeaking();

    this.completedTeachingSteps.clear();

    this.knowledgeCheckedSteps.clear();
    this.adaptiveCheckDifficulty = 'BASIC';
    this.adaptiveNeedsPractice = false;

    ++this.historyRequestId;
    ++this.workspaceRequestId;

    this.lessonLoading.set(true);

    this.lessonError.set('');

    this.classroomPreparationRequired.set(false);

    this.question.set('');

    this.messages.set([]);

    this.questionError.set('');

    this.questionLoading.set(false);

    this.askIshOpen.set(false);

    this.askIshExpanded.set(false);

    this.notesOpen.set(false);

    this.detailedTheoryOpen.set(false);

    this.resetDetailedTheorySession();

    this.classroomTheory.clearFeedback();

    this.currentStepIndex.set(0);

    this.workspaceConfig.set(null);

    this.workspaceLoading.set(false);

    this.workspaceError.set('');

    this.resetCodeWorkspace();

    this.resetWhiteboardWorkspace();

    this.conceptFinished.set(false);

    this.liveCodingStarted.set(false);

    this.autoStartedLessons.delete(lessonId);

    try {
      if (!Number.isSafeInteger(lessonId) || lessonId <= 0) {
        throw new Error('Invalid lesson ID.');
      }
      await Promise.all([
        this.lessonService.initializeLessons(),

        this.loadClassroomPreferences(isCurrent),
      ]);

      if (!isCurrent()) {
        return;
      }
      await this.lessonService.initializeProgress();

      if (!isCurrent()) {
        return;
      }
      if (publicationCompleted) {
        await this.lessonService.loadPublishedLesson(lessonId);
      } else {
        await this.lessonService.loadLessonSteps(lessonId);
      }

      if (!isCurrent()) {
        return;
      }

      const lesson = this.lessonService.getLesson(lessonId);

      if (!lesson) {
        this.lessonError.set('Lesson not found.');

        return;
      }

      if (lesson.steps.length === 0) {
        this.classroomPreparationRequired.set(true);

        return;
      }

      const savedProgress = this.lessonService.getProgress(lessonId);

      const savedStepIndex = savedProgress?.stepIndex ?? 0;

      const reviewStep = Number(this.route.snapshot.queryParamMap.get('reviewStep'));
      const reviewIndex =
        reviewStep > 0 ? lesson.steps.findIndex((step) => step.id === reviewStep) : -1;
      const safeStepIndex =
        reviewIndex >= 0
          ? reviewIndex
          : Math.max(0, Math.min(savedStepIndex, lesson.steps.length - 1));

      this.currentStepIndex.set(safeStepIndex);

      await this.loadWorkspace(lessonId);

      if (!isCurrent()) {
        return;
      }

      await this.loadQuestionHistory(lessonId);

      if (!isCurrent()) {
        return;
      }

      if (
        reviewIndex < 0 &&
        !savedProgress?.completed &&
        savedStepIndex === safeStepIndex &&
        savedProgress?.checkpoint
      ) {
        this.checkpoint = { ...savedProgress.checkpoint, lessonId, stepIndex: safeStepIndex };
        this.autoStartedLessons.add(lessonId);
      }
    } catch (error) {
      if (!isCurrent()) {
        return;
      }

      this.classroomPreparationRequired.set(false);

      this.lessonError.set(
        publicationCompleted
          ? 'Your classroom was prepared, but its teaching content could not be loaded. Please try again.'
          : 'Unable to load this lesson or your saved progress. Please try again.',
      );
    } finally {
      if (isCurrent()) {
        this.lessonLoading.set(false);

        if (
          !this.lessonError() &&
          !this.classroomPreparationRequired() &&
          this.classroomPreferencesLoaded() &&
          this.currentStep()
        ) {
          this.startLessonAutomatically(lessonId);
        }
      }
    }
  }

  onClassroomPrepared(lessonId: number): void {
    if (
      this.destroyed ||
      this.lessonId() !== lessonId ||
      this.lessonLoading() ||
      !this.classroomPreparationRequired()
    ) {
      return;
    }
    void this.initializeClassroom(lessonId, true);
  }

  retryClassroomLoading(): void {
    if (this.destroyed || this.lessonLoading()) {
      return;
    }

    void this.initializeClassroom(this.lessonId());
  }

  readonly conceptFinished = signal(false);
  readonly liveCodingStarted = signal(false);

  async loadWorkspace(lessonId: number): Promise<void> {
    const requestId = ++this.workspaceRequestId;

    this.workspaceLoading.set(true);
    this.workspaceError.set('');
    this.workspaceConfig.set(null);

    try {
      const config = await firstValueFrom(this.workspaceService.getWorkspace(lessonId));

      if (this.destroyed || requestId !== this.workspaceRequestId || this.lessonId() !== lessonId) {
        return;
      }

      this.workspaceConfig.set(config);
    } catch (error) {
      if (this.destroyed || requestId !== this.workspaceRequestId || this.lessonId() !== lessonId) {
        return;
      }
      this.workspaceError.set('Unable to load the teaching workspace.');
    } finally {
      if (!this.destroyed && requestId === this.workspaceRequestId) {
        this.workspaceLoading.set(false);
      }
    }
  }

  private resetCodeWorkspace(): void {
    this.codeNarrationIndex.set(-1);
    ++this.codeRequestId;
    this.cancelLiveCode();
    this.visibleCode.set('');
    this.liveCodeLineIndex.set(-1);
    this.teachingPhase.set('CONCEPT');

    this.activeCodeExample.set(null);

    this.codeLoading.set(false);
    this.codeError.set('');
  }

  async loadStepCode(lessonId: number, stepId: number): Promise<void> {
    const requestId = ++this.codeRequestId;

    this.codeLoading.set(true);
    this.codeError.set('');

    this.activeCodeExample.set(null);

    try {
      const response = await firstValueFrom(this.lessonCodeApi.getStepCode(lessonId, stepId));

      if (
        this.destroyed ||
        requestId !== this.codeRequestId ||
        this.lessonId() !== lessonId ||
        this.currentStep()?.id !== stepId ||
        !this.usesLegacyCodeWorkspace()
      ) {
        return;
      }

      this.activeCodeExample.set(response.examples[0] ?? null);
    } catch (error) {
      if (
        this.destroyed ||
        requestId !== this.codeRequestId ||
        this.lessonId() !== lessonId ||
        this.currentStep()?.id !== stepId ||
        !this.usesLegacyCodeWorkspace()
      ) {
        return;
      }

      this.codeError.set('Unable to load the code example.');
    } finally {
      if (
        !this.destroyed &&
        requestId === this.codeRequestId &&
        this.lessonId() === lessonId &&
        this.currentStep()?.id === stepId
      ) {
        this.codeLoading.set(false);

        this.beginLiveCodingWhenReady();
      }
    }
  }

  private resetWhiteboardWorkspace(): void {
    ++this.whiteboardRequestVersion;

    this.whiteboardActions.set([]);
    this.whiteboardLoading.set(false);
    this.whiteboardError.set('');
  }

  async loadStepWhiteboard(lessonId: number, stepId: number): Promise<void> {
    const version = ++this.whiteboardRequestVersion;

    this.whiteboardActions.set([]);
    this.whiteboardError.set('');
    this.whiteboardLoading.set(true);

    try {
      const actions = await firstValueFrom(this.whiteboardApi.getStepWhiteboard(lessonId, stepId));

      if (
        this.destroyed ||
        version !== this.whiteboardRequestVersion ||
        this.lessonId() !== lessonId ||
        this.currentStep()?.id !== stepId ||
        !this.usesWhiteboardWorkspace()
      ) {
        return;
      }

      this.whiteboardActions.set(actions);
    } catch (error) {
      if (
        this.destroyed ||
        version !== this.whiteboardRequestVersion ||
        this.lessonId() !== lessonId ||
        this.currentStep()?.id !== stepId ||
        !this.usesWhiteboardWorkspace()
      ) {
        return;
      }

      this.whiteboardError.set('Unable to load the teaching whiteboard.');
    } finally {
      if (
        !this.destroyed ||
        version === this.whiteboardRequestVersion ||
        this.lessonId() !== lessonId ||
        this.currentStep()?.id !== stepId
      ) {
        return;
      }
    }
  }

  toggleAutoAdvance(): void {
    this.autoAdvance.update((value) => !value);
  }

  private captureCheckpoint(): TeachingCheckpoint | null {
    if (this.playbackState() !== 'teaching' && this.playbackState() !== 'paused') {
      return null;
    }

    return {
      lessonId: this.lessonId(),
      stepIndex: this.currentStepIndex(),
      phase: this.teachingPhase(),

      sentenceIndex: Math.max(
        0,
        this.highlightedSentenceIndex() >= 0
          ? this.highlightedSentenceIndex()
          : this.captionOffset(),
      ),

      codeLineIndex: Math.max(0, this.liveCodeLineIndex()),

      visualEventIndex: Math.max(0, this.visualNarrationIndex()),

      codeNarrationIndex: Math.max(0, this.codeNarrationIndex()),
    };
  }

  private checkpointIsValid(
    checkpoint: TeachingCheckpoint | null,
  ): checkpoint is TeachingCheckpoint {
    return (
      checkpoint !== null &&
      checkpoint.lessonId === this.lessonId() &&
      checkpoint.stepIndex === this.currentStepIndex()
    );
  }

  private readonly teachingStream = inject(ClassroomTeachingStream);
  private readonly streamKey = signal('');
  private readonly streamSentences = signal<TeachingSentence[]>([]);
  readonly teachingStreamError = signal('');
  readonly spokenTeachingStage = computed(() => {
    if (
      this.teachingPhase() !== 'CONCEPT' ||
      this.streamKey() !== `${this.lessonId()}:${this.currentStepIndex()}`
    )
      return '';
    const index = this.activeCaptionSentenceIndex();
    const sentence = this.streamSentences()[index];
    return sentence?.phase === 'CONCEPT'
      ? 'Concept explanation'
      : sentence?.phase === 'EXAMPLE'
        ? 'Worked example and recap'
        : '';
  });
  private streamAbort: AbortController | null = null;
  private streamFinished = false;
  private streamPrefetchCursor = 0;
  readonly seekableSentenceCount = computed(() =>
    this.teachingPhase() === 'CONCEPT'
      ? this.streamSentences().length
      : this.displayedCaptionSentences().length,
  );
  private prefetchTeachingAudio(): void {
    for (const sentence of this.streamSentences().slice(
      this.streamPrefetchCursor,
      this.streamPrefetchCursor + 3,
    )) {
      void this.teacherVoice.prepareSentence(sentence.text).catch(() => undefined);
    }
  }
  private teachingPump: (() => void) | null = null;

  private clearTeachingStream(): void {
    this.streamAbort?.abort();
    this.streamAbort = null;
    this.streamKey.set('');
    this.streamSentences.set([]);
    this.streamFinished = false;
    this.streamPrefetchCursor = 0;
    this.teachingPump = null;
  }

  startSpeaking(fromSentenceIndex = 0): void {
    if (this.destroyed || !this.teacherVoice.supported() || !this.currentStep()) return;
    const key = `${this.lessonId()}:${this.currentStepIndex()}`;
    const fresh = this.streamKey() !== key;
    if (fresh && this.teachingRetrySeconds()) {
      this.teachingStreamError.set('AI request limit reached. Please wait before retrying.');
      return;
    }
    if (fresh) {
      this.clearTeachingStream();
      this.streamKey.set(key);
      this.lastTeachingSentenceIndex.set(-1);
      this.teachingStreamError.set('');
    }
    const operation = ++this.operationId;
    this.studentSpeech.stop();
    this.teacherVoice.stop();
    this.checkpoint = null;
    this.teachingPhase.set('CONCEPT');
    this.activeTeachingEvent.set(null);
    this.conceptFinished.set(false);
    this.liveCodingStarted.set(false);
    this.cancelLiveCode();
    this.playbackState.set('teaching');
    let next = fresh ? 0 : Math.max(0, Math.min(fromSentenceIndex, this.streamSentences().length));
    this.lastTeachingSentenceIndex.set(next - 1);
    this.streamPrefetchCursor = next;
    this.prefetchTeachingAudio();
    let busy = false;
    const valid = () =>
      !this.destroyed && operation === this.operationId && this.streamKey() === key;
    const pump = (): void => {
      if (!valid() || busy || this.playbackState() !== 'teaching') return;
      const sentence = this.streamSentences()[next];
      if (!sentence) {
        if (!this.streamFinished) return;
        this.teachingPump = null;
        this.playbackState.set('idle');
        if (this.teachingStreamError()) return;
        const visual = this.currentVisualSpec();
        if (visual && visual.type !== 'none' && this.visualNarrationEvents().length)
          this.startVisualNarration();
        else if (this.usesLegacyCodeWorkspace()) {
          this.conceptFinished.set(true);
          this.beginLiveCodingWhenReady();
        } else this.advanceAfterTeaching();
        return;
      }
      const index = next++;
      this.streamPrefetchCursor = index;
      this.prefetchTeachingAudio();
      busy = true;
      this.captionOffset.set(index);
      this.teacherVoice.speakSentences(
        [sentence.text],
        (reason) => {
          if (!valid()) return;
          busy = false;
          if (reason !== 'completed') {
            this.playbackState.set('idle');
            return;
          }
          queueMicrotask(pump);
        },
        () => {
          if (!valid()) return;
          this.voiceHasStarted.set(true);
          this.lastTeachingSentenceIndex.set(index);
        },
      );
    };
    this.teachingPump = pump;
    if (fresh) {
      const controller = new AbortController();
      this.streamAbort = controller;
      void this.teachingStream
        .run(this.lessonId(), this.currentStepIndex(), controller.signal, (sentence) => {
          if (this.streamAbort !== controller) return;
          this.streamSentences.update((items) => [...items, sentence]);
          this.prefetchTeachingAudio();
          this.teachingPump?.();
        })
        .then(() => {
          if (this.streamAbort !== controller) return;
          this.streamFinished = true;
          this.teachingPump?.();
        })
        .catch((error) => {
          if (this.streamAbort !== controller) return;
          this.teachingStreamError.set(
            error instanceof AiRateLimitError
              ? error.message
              : 'Live teaching disconnected. Stop and play to retry.',
          );
          this.streamFinished = true;
          this.teachingPump?.();
        });
    }
    pump();
  }

  startPreparedSpeaking(fromSentenceIndex = 0): void {
    const sentences = this.teachingSentences();
    const events = this.teachingEvents();

    if (this.destroyed || !this.teacherVoice.supported() || !sentences.length) {
      return;
    }

    this.conceptFinished.set(false);
    this.liveCodingStarted.set(false);

    this.teachingPhase.set('CONCEPT');

    this.visualNarrationIndex.set(-1);
    this.codeNarrationIndex.set(-1);

    this.cancelLiveCode();

    this.visibleCode.set('');
    this.liveCodeLineIndex.set(-1);

    const operation = ++this.operationId;

    this.studentSpeech.stop();
    this.teacherVoice.stop();

    const startIndex = Math.max(0, Math.min(fromSentenceIndex, sentences.length - 1));

    this.checkpoint = null;

    this.visualTimelineIndex.set(startIndex - 1);
    this.captionOffset.set(startIndex);
    this.lastTeachingSentenceIndex.set(startIndex - 1);

    this.activeTeachingEvent.set(null);

    this.playbackState.set('teaching');

    this.teacherVoice.speakSentences(
      sentences.slice(startIndex),

      (reason) => {
        if (this.destroyed || operation !== this.operationId) {
          return;
        }
        if (reason !== 'completed') {
          this.playbackState.set('idle');

          return;
        }

        this.activeTeachingEvent.set(null);
        this.playbackState.set('idle');

        const visual = this.currentVisualSpec();

        const visualEvents = this.visualNarrationEvents();

        const shouldNarrateVisual =
          visual !== null && visual.type !== 'none' && visualEvents.length > 0;

        if (shouldNarrateVisual) {
          this.startVisualNarration();

          return;
        }

        if (this.usesLegacyCodeWorkspace()) {
          this.conceptFinished.set(true);

          this.beginLiveCodingWhenReady();

          return;
        }

        this.advanceAfterTeaching();
      },

      (relativeIndex) => {
        if (this.destroyed || operation !== this.operationId) {
          return;
        }

        const absoluteIndex = startIndex + relativeIndex;

        this.lastTeachingSentenceIndex.set(absoluteIndex);

        this.visualTimelineIndex.set(absoluteIndex);

        this.activeTeachingEvent.set(events[absoluteIndex] ?? null);
      },
    );
  }

  private codeLinesBeforeNarrationEvent(eventIndex: number): number {
    const events = this.codeNarrationEvents();
    const totalLines = this.liveCodeLines().length;

    let completedLines = 0;

    for (let i = 0; i < eventIndex; i++) {
      const endLine = events[i]?.endLine;

      if (endLine != null) {
        completedLines = Math.max(completedLines, Math.min(endLine, totalLines));
      }
    }

    return completedLines;
  }

  readonly displayedCaptionSentences = computed<string[]>(() => {
    const phase = this.teachingPhase();

    if (phase === 'VISUAL') {
      return this.visualNarrationEvents().map((event) => event.text);
    }

    if (phase === 'LIVE_CODING') {
      const generatedEvents = this.codeNarrationEvents();

      if (generatedEvents.length > 0) {
        return generatedEvents.map((event) => event.narration);
      }

      return this.liveCodeLines().map((line) => line.explanation);
    }

    return this.captionSentences();
  });

  readonly visibleTeachingTranscript = computed<string[]>(() => {
    const sentences = this.displayedCaptionSentences();
    if (this.teachingPhase() !== 'CONCEPT') return sentences;
    if (this.streamKey() !== `${this.lessonId()}:${this.currentStepIndex()}`) return [];
    return sentences.slice(0, Math.max(0, this.lastTeachingSentenceIndex() + 1));
  });

  readonly activeCaptionSentenceIndex = computed<number>(() => {
    const state = this.playbackState();

    if (state !== 'teaching' && state !== 'paused') {
      return -1;
    }

    const phase = this.teachingPhase();

    if (phase === 'VISUAL') {
      return this.visualNarrationIndex();
    }

    if (phase === 'LIVE_CODING') {
      return this.spokenCodeIndex();
    }

    return this.lastTeachingSentenceIndex();
  });

  captionSentenceWords(sentence: string): string[] {
    return sentence.match(/\S+/g) ?? [];
  }

  readonly playerSubtitle = computed(() => {
    if (!this.captionsEnabled()) return '';
    if (this.liveModeEnabled()) {
      return this.geminiLive.speaking() ? this.geminiLive.outputTranscript().trim() : '';
    }
    if (this.playbackState() === 'answering') {
      return this.currentAnswerSentence();
    }
    const index = this.activeCaptionSentenceIndex();
    return index >= 0 ? (this.displayedCaptionSentences()[index] ?? '') : '';
  });

  readonly activeCaptionWordIndex = computed<number>(() => {
    if (this.playbackState() !== 'teaching') {
      return -1;
    }

    if (!this.teacherVoice.speaking()) {
      return -1;
    }

    return this.teacherVoice.currentWordIndex();
  });

  toggleVoicePlayback(): void {
    if (this.destroyed || this.detailedTheoryOpen()) {
      return;
    }

    const state = this.playbackState();

    this.teacherVoice.unlockAudio();

    this.teacherVoice.startAudioFromUserGesture();

    if (state === 'teaching') {
      if (this.teachingPhase() === 'LIVE_CODING') {
        this.liveCodePaused = true;
      }

      this.teacherVoice.pause();

      this.playbackState.set('paused');
      this.persistTeachingCheckpoint(this.captureCheckpoint());

      return;
    }

    if (state === 'paused') {
      if (this.checkpointIsValid(this.checkpoint)) {
        this.liveCodePaused = false;

        this.resumeOrIdle();

        return;
      }

      if (this.teachingPhase() === 'LIVE_CODING') {
        this.liveCodePaused = false;
      }

      this.teacherVoice.resume();

      this.playbackState.set('teaching');
      this.teachingPump?.();

      return;
    }

    if (state === 'idle') {
      if (this.checkpointIsValid(this.checkpoint)) {
        this.resumeOrIdle();
        return;
      }

      if (this.teachingPhase() === 'LIVE_CODING' && this.liveCodeLines().length) {
        this.startLiveCoding(Math.max(0, this.liveCodeLineIndex()));
      } else {
        this.startSpeaking();
      }
    }
  }

  selectVoice(name: string): void {
    if (this.destroyed || this.voiceSettingsDisabled()) {
      return;
    }

    const validVoice = this.kokoroVoices.some((voice) => voice.id === name);

    if (!validVoice) {
      return;
    }

    if (this.teacherVoice.selectedVoiceName() === name) {
      return;
    }

    this.teacherVoice.setVoice(name);
  }

  setClassroomSpeechRate(value: number): void {
    if (this.destroyed || this.voiceSettingsDisabled()) {
      return;
    }

    if (!Number.isFinite(value)) {
      return;
    }

    const safeRate = Math.round(Math.min(1.5, Math.max(0.7, value)) * 100) / 100;

    this.speechRate.set(safeRate);

    this.teacherVoice.setSpeechRate(safeRate);
  }
  readonly classroomSpeechRateLabel = computed(() => {
    const rate = this.speechRate();

    if (rate < 0.9) {
      return 'Slower';
    }

    if (rate > 1.1) {
      return 'Faster';
    }

    return 'Natural';
  });

  stopSpeaking(): void {
    this.clearTeachingStream();
    this.demonstrationPreview.set(false);
    this.playback.clearQueue();
    this.questionStreamAbort?.abort();
    this.questionStreamAbort = null;

    this.resetKnowledgeCheckSession();

    ++this.operationId;

    this.conceptFinished.set(false);

    this.liveCodingStarted.set(false);

    this.cancelLiveCode();

    this.liveCodeLineIndex.set(-1);

    this.studentSpeech.stop();

    this.teacherVoice.stop();

    this.checkpoint = null;

    this.questionLoading.set(false);

    this.captionOffset.set(0);

    this.lastTeachingSentenceIndex.set(-1);

    this.visualTimelineIndex.set(-1);

    this.visualNarrationIndex.set(-1);

    this.teachingPhase.set('CONCEPT');

    this.activeTeachingEvent.set(null);

    this.answerSentences.set([]);

    this.answerSentenceIndex.set(-1);

    this.answerPaused.set(false);

    this.playbackState.set('idle');
  }

  readonly knowledgeCheckModeLabel = computed(() => {
    switch (this.knowledgeCheckMode()) {
      case 'off':
        return 'Off';

      case 'frequent':
        return 'Frequent';

      default:
        return 'Adaptive';
    }
  });

  readonly knowledgeCheckModeDescription = computed(() => {
    switch (this.knowledgeCheckMode()) {
      case 'off':
        return 'Knowledge checks are available manually.';

      case 'frequent':
        return 'Ish checks your understanding every two completed steps.';

      default:
        return 'Ish checks your understanding early, adjusts question difficulty, and checks more often when you need practice.';
    }
  });
  private getCurrentKnowledgeCheckKey(): string | null {
    const lesson = this.lesson();

    const step = this.currentStep();

    if (!lesson || !step) {
      return null;
    }

    return `${lesson.id}:${step.id}`;
  }

  private getCompletedTeachingStepCount(lessonId: number): number {
    const prefix = `${lessonId}:`;

    let count = 0;

    for (const key of this.completedTeachingSteps) {
      if (key.startsWith(prefix)) {
        count++;
      }
    }

    return count;
  }

  private shouldStartAutomaticKnowledgeCheck(): boolean {
    if (
      this.destroyed ||
      this.knowledgeCheckMode() === 'off' ||
      this.knowledgeCheckDisabled() ||
      this.knowledgeCheckOpen()
    ) {
      return false;
    }

    const lesson = this.lesson();

    const key = this.getCurrentKnowledgeCheckKey();

    if (!lesson || !key) {
      return false;
    }

    // The current teaching step must be completed.

    if (!this.completedTeachingSteps.has(key)) {
      return false;
    }

    // Do not repeatedly check the same step.

    if (this.knowledgeCheckedSteps.has(key)) {
      return false;
    }

    // Always offer a check at the final step
    // when automatic knowledge checks are enabled.

    if (this.isLastStep()) {
      return true;
    }

    const completedCount = this.getCompletedTeachingStepCount(lesson.id);

    if (completedCount === 0) {
      return false;
    }

    if (
      this.knowledgeCheckMode() === 'adaptive' &&
      (completedCount === 1 || this.adaptiveNeedsPractice)
    ) {
      return true;
    }

    const interval = this.knowledgeCheckMode() === 'frequent' ? 2 : 3;

    return completedCount % interval === 0;
  }
  private advanceAfterTeaching(): void {
    if (
      this.destroyed ||
      this.knowledgeCheckOpen() ||
      this.detailedTheoryOpen() ||
      this.askIshOpen()
    ) {
      return;
    }

    this.playbackState.set('idle');

    this.activeTeachingEvent.set(null);

    this.conceptFinished.set(false);

    const key = this.getCurrentKnowledgeCheckKey();

    if (key) {
      this.completedTeachingSteps.add(key);
    }

    // ==============================================
    // AUTOMATIC KNOWLEDGE CHECK
    // ==============================================

    if (this.shouldStartAutomaticKnowledgeCheck()) {
      this.openKnowledgeCheck('automatic');

      if (this.knowledgeCheckOpen()) {
        return;
      }
    }

    // ==============================================
    // NORMAL CLASSROOM CONTINUATION
    // ==============================================

    this.continueAfterCompletedTeaching();
  }
  private continueAfterCompletedTeaching(): void {
    if (
      this.destroyed ||
      this.knowledgeCheckOpen() ||
      this.detailedTheoryOpen() ||
      this.askIshOpen()
    ) {
      return;
    }

    this.playbackState.set('idle');

    if (this.autoAdvance() && !this.isLastStep()) {
      this.nextStep();

      this.startSpeaking();
    }
  }

  startVoiceQuestion(): void {
    this.openAskIsh();
    if (
      !this.studentSpeech.supported() ||
      this.playbackState() === 'listening' ||
      this.playbackState() === 'answering'
    ) {
      return;
    }

    const checkpoint = this.checkpoint ?? this.captureCheckpoint();

    this.preserveCheckpoint(checkpoint);

    ++this.operationId;
    this.teacherVoice.stop();
    this.activeTeachingEvent.set(null);

    this.playbackState.set('listening');

    const operation = this.operationId;

    const started = this.studentSpeech.start(
      (transcript) => {
        if (this.destroyed || operation !== this.operationId) {
          return;
        }

        this.question.set(transcript);

        void this.submitQuestion(this.checkpoint);
      },

      (outcome) => {
        if (
          this.destroyed ||
          operation !== this.operationId ||
          this.playbackState() !== 'listening'
        ) {
          return;
        }

        if (outcome === 'empty' || outcome === 'error') {
          this.playbackState.set('waiting-for-student');
        }
      },
    );

    if (!started) {
      this.resumeOrIdle();
    }
  }

  finishVoiceQuestion(): void {
    if (this.playbackState() === 'listening') {
      this.studentSpeech.finish();
    }
  }

  cancelVoiceQuestion(): void {
    if (this.playbackState() !== 'listening') {
      return;
    }

    ++this.operationId;

    this.studentSpeech.stop();

    this.resumeOrIdle();
  }

  private resumeOrIdle(): void {
    const checkpoint = this.checkpoint;

    this.checkpoint = null;
    this.playbackState.set('idle');

    if (!this.checkpointIsValid(checkpoint)) {
      return;
    }

    switch (checkpoint.phase) {
      case 'VISUAL':
        this.startVisualNarration(checkpoint.visualEventIndex);
        return;

      case 'LIVE_CODING': {
        if (this.hasGeneratedCodeNarration()) {
          this.codeNarrationIndex.set(checkpoint.codeNarrationIndex);

          this.startLiveCoding();
          return;
        }

        this.startLiveCoding(checkpoint.codeLineIndex);
        return;
      }

      case 'CONCEPT':
        this.startSpeaking(checkpoint.sentenceIndex);
        return;
    }
  }

  askQuestion(): void {
    if (this.questionRetrySeconds()) return;
    const text = this.question().trim();

    if (
      !text ||
      this.questionLoading() ||
      this.lessonLoading() ||
      this.liveModeEnabled() ||
      this.playbackState() === 'listening' ||
      this.playbackState() === 'answering'
    ) {
      return;
    }

    this.openAskIsh();

    void this.submitQuestion(this.checkpoint ?? this.captureCheckpoint());
  }

  private async loadQuestionHistory(lessonId: number): Promise<void> {
    const requestId = ++this.historyRequestId;

    const initialMessages = this.messages();

    try {
      const history = await firstValueFrom(this.studentQuestionApi.getHistory(lessonId));

      if (this.destroyed || requestId !== this.historyRequestId || this.lessonId() !== lessonId) {
        return;
      }

      const historyMessages: ClassroomMessage[] = history.flatMap((item) => [
        {
          role: 'student' as const,
          content: item.question,
        },
        {
          role: 'teacher' as const,
          content: item.answer ?? 'No answer was saved.',
        },
      ]);

      const currentMessages = this.messages();

      const initialPrefixIsUnchanged =
        initialMessages.length <= currentMessages.length &&
        initialMessages.every((message, index) => currentMessages[index] === message);

      const newMessages = initialPrefixIsUnchanged
        ? currentMessages.slice(initialMessages.length)
        : currentMessages;

      this.messages.set([...historyMessages, ...newMessages]);
    } catch (error) {
      if (!this.destroyed && requestId === this.historyRequestId) {
        this.questionError.set('Unable to load saved question history.');
      }
    }
  }

  private questionStreamAbort: AbortController | null = null;

  private async submitQuestion(checkpoint: TeachingCheckpoint | null): Promise<void> {
    if (this.questionRetrySeconds()) return;
    const text = this.question().trim();

    const lessonId = this.lessonId();
    const stepIndex = this.currentStepIndex();

    if (
      !text ||
      this.questionLoading() ||
      this.playbackState() === 'answering' ||
      !this.lesson() ||
      !this.currentStep() ||
      this.lessonLoading()
    ) {
      return;
    }

    const operation = ++this.operationId;

    this.studentSpeech.stop();
    this.teacherVoice.stop();

    this.activeTeachingEvent.set(null);

    this.preserveCheckpoint(checkpoint);

    this.questionLoading.set(true);
    this.questionError.set('');

    this.playbackState.set('answering');

    this.question.set('');

    this.messages.update((messages) => [
      ...messages,
      {
        role: 'student',
        content: text,
      },
    ]);

    try {
      const controller = new AbortController();
      this.questionStreamAbort = controller;
      const messageIndex = this.messages().length;
      this.messages.update((messages) => [...messages, { role: 'teacher', content: '' }]);
      let partial = '';
      const valid = () =>
        !this.destroyed && operation === this.operationId && this.lessonId() === lessonId;
      const narration = this.playback.startAnswer(this.teacherVoice, valid, () =>
        this.voiceHasStarted.set(true),
      );
      const saved = await this.studentQuestionApi.streamQuestion(
        lessonId,
        { stepIndex, question: text },
        controller.signal,
        (delta) => {
          if (!valid()) {
            controller.abort();
            return;
          }
          partial += delta;
          this.messages.update((messages) =>
            messages.map((message, index) =>
              index === messageIndex ? { ...message, content: partial } : message,
            ),
          );
        },
        (sentence) => {
          if (!valid()) {
            controller.abort();
            return;
          }
          narration.append(sentence);
        },
      );
      if (!valid()) return;
      this.questionLoading.set(false);
      this.messages.update((messages) =>
        messages.map((message, index) =>
          index === messageIndex ? { ...message, content: saved.answer } : message,
        ),
      );
      narration.finish(this.teacherVoice.splitSentences(saved.answer));
    } catch (error) {
      if (this.destroyed || operation !== this.operationId || this.lessonId() !== lessonId) {
        return;
      }

      this.playback.clearQueue();
      this.teacherVoice.stop();
      this.answerPaused.set(false);
      this.questionLoading.set(false);
      if (error instanceof AiRateLimitError) {
        if (!this.question().trim()) this.question.set(text);
        this.messages.update((messages) => messages.slice(0, -2));
        this.questionError.set(error.message);
        this.resumeOrIdle();
        return;
      }
      this.questionError.set('The AI teacher could not answer right now. Please try again.');

      this.messages.update((messages) => [
        ...messages,
        {
          role: 'teacher',
          content: 'I could not answer that question right now. Please try again.',
        },
      ]);

      this.resumeOrIdle();
    } finally {
      if (operation === this.operationId) this.questionStreamAbort = null;
    }
  }

  continueTeaching(): void {
    if (this.destroyed || this.playbackState() !== 'waiting-for-student') {
      return;
    }
    if (this.liveModeEnabled() || this.liveModeLoading()) {
      this.disableLiveMode();
    }

    this.resumeOrIdle();
  }

  private preserveCheckpoint(checkpoint: TeachingCheckpoint | null): void {
    if (!this.checkpoint && checkpoint) {
      this.checkpoint = checkpoint;
      this.persistTeachingCheckpoint(checkpoint);
    }
  }

  private persistTeachingCheckpoint(checkpoint: TeachingCheckpoint | null): void {
    if (!this.checkpointIsValid(checkpoint) || this.lessonLoading()) return;
    const { lessonId, stepIndex, ...position } = checkpoint;
    if (position.phase === 'CONCEPT' && this.streamKey() === `${lessonId}:${stepIndex}`)
      position.sentenceIndex = 0;
    this.lessonService.saveProgress(lessonId, stepIndex, position);
  }

  nextStep(): void {
    const lesson = this.lesson();

    if (!lesson || this.isLastStep()) {
      return;
    }

    this.stopSpeaking();
    this.conceptFinished.set(false);
    this.liveCodingStarted.set(false);

    const nextIndex = this.currentStepIndex() + 1;

    this.currentStepIndex.set(nextIndex);

    this.lessonService.saveProgress(lesson.id, nextIndex);
    this.askIshOpen.set(false);
  }

  previousStep(): void {
    const lesson = this.lesson();

    if (!lesson) {
      return;
    }

    this.stopSpeaking();
    this.conceptFinished.set(false);
    this.liveCodingStarted.set(false);

    const previousIndex = Math.max(0, this.currentStepIndex() - 1);

    this.currentStepIndex.set(previousIndex);

    this.lessonService.saveProgress(lesson.id, previousIndex);
    this.askIshOpen.set(false);
  }

  restartLesson(): void {
    const lesson = this.lesson();

    if (!lesson) {
      return;
    }

    this.stopSpeaking();

    this.lessonService.restartLesson(lesson.id);

    this.currentStepIndex.set(0);

    this.question.set('');
    this.messages.set([]);
    this.askIshOpen.set(false);
  }

  readonly lessonCelebrationVisible = signal(false);

  readonly celebrationParticles = Array.from({ length: 24 }, (_, index) => index);

  private lessonCelebrationTimer: ReturnType<typeof setTimeout> | null = null;

  private showLessonCelebration(): void {
    if (this.lessonCelebrationTimer !== null) {
      clearTimeout(this.lessonCelebrationTimer);
    }

    this.lessonCelebrationVisible.set(true);

    this.lessonCelebrationTimer = setTimeout(() => {
      this.lessonCelebrationVisible.set(false);

      this.lessonCelebrationTimer = null;
    }, 3500);
  }

  markComplete(): void {
    const lesson = this.lesson();

    if (!lesson || !this.isLastStep() || this.isCompleted() || this.lessonCelebrationVisible()) {
      return;
    }

    this.stopSpeaking();

    this.lessonService.completeLesson(lesson.id);

    this.showLessonCelebration();
  }

  private sendCurrentLessonToLive(): void {
    if (!this.geminiLive.connected() || !this.lesson() || !this.currentStep()) {
      return;
    }

    const lesson = this.lesson()!;
    const step = this.currentStep()!;

    const checkpoint = this.checkpoint;

    this.geminiLive.sendLessonContext({
      lessonTitle: lesson.title,
      subject: lesson.subject,
      chapter: lesson.chapter,
      stepTitle: step.title,
      explanation: step.explanation,
      currentSentenceIndex:
        checkpoint?.sentenceIndex ?? Math.max(0, this.lastTeachingSentenceIndex()),
      currentPhase: checkpoint?.phase ?? this.teachingPhase(),
      code: this.classroomCode(),
    });
  }

  ngOnDestroy(): void {
    if (this.checkpointTimer !== null) clearInterval(this.checkpointTimer);
    this.checkpointTimer = null;
    this.persistTeachingCheckpoint(this.checkpoint ?? this.captureCheckpoint());
    const screen = this.classroomScreen()?.nativeElement;
    if (screen && screen.ownerDocument.fullscreenElement === screen) {
      void screen.ownerDocument.exitFullscreen().catch(() => undefined);
    }

    this.destroyed = true;
    this.detailedTheoryOpen.set(false);

    this.resetDetailedTheorySession();
    ++this.codingPracticeRequestId;

    ++this.codingPracticeHistoryRequestId;

    ++this.classroomLoadVersion;
    ++this.historyRequestId;
    ++this.workspaceRequestId;
    ++this.operationId;

    this.disableLiveMode();

    this.resetCodeWorkspace();
    this.resetWhiteboardWorkspace();

    this.stopSpeaking();

    this.autoStartedLessons.clear();

    if (this.lessonCelebrationTimer !== null) {
      clearTimeout(this.lessonCelebrationTimer);

      this.lessonCelebrationTimer = null;
    }
  }

  readonly visualSentenceIndex = computed(() => {
    const state = this.playbackState();

    if (
      state === 'listening' ||
      state === 'answering' ||
      state === 'paused' ||
      state === 'waiting-for-student'
    ) {
      return this.checkpoint?.sentenceIndex ?? this.lastTeachingSentenceIndex();
    }

    return this.highlightedSentenceIndex();
  });

  readonly synchronizedSentenceIndex = computed(() => {
    // Legacy board and code actions are indexed by concept sentences,
    // not by the independent visual, code or answer narration queues.
    return this.visualTimelineIndex();
  });

  readonly liveStudentTranscript = signal('');
  readonly liveTeacherTranscript = signal('');

  private liveSessionVersion = 0;

  private liveQuestionCheckpointSaved = false;

  async enableLiveMode(): Promise<void> {
    if (
      this.destroyed ||
      this.liveModeLoading() ||
      this.liveModeEnabled() ||
      this.lessonLoading() ||
      !this.currentStep()
    ) {
      return;
    }

    const lessonId = this.lessonId();
    const sessionVersion = ++this.liveSessionVersion;

    const isCurrent = (): boolean =>
      !this.destroyed && this.lessonId() === lessonId && this.liveSessionVersion === sessionVersion;

    this.liveModeLoading.set(true);
    this.liveModeError.set('');
    this.liveStudentTranscript.set('');
    this.liveTeacherTranscript.set('');

    this.liveQuestionCheckpointSaved = false;

    const state = this.playbackState();

    if (state === 'teaching' || state === 'paused') {
      this.preserveCheckpoint(this.captureCheckpoint());

      ++this.operationId;

      this.cancelLiveCode();
      this.teacherVoice.stop();
      this.studentSpeech.stop();

      this.activeTeachingEvent.set(null);

      this.playbackState.set('waiting-for-student');
    }

    try {
      const session = await firstValueFrom(this.geminiLiveApi.createSession());

      if (!isCurrent()) return;

      await this.geminiLive.connect(session, {
        onReady: () => {
          if (!isCurrent()) return;
          this.liveModeError.set('');
        },

        onInterrupted: () => {
          if (!isCurrent()) return;
          this.handleLiveInterruption();
        },

        onInputTranscript: (text) => {
          if (!isCurrent()) return;

          const transcript = text.trim();

          this.liveStudentTranscript.set(transcript);

          if (transcript && !this.liveQuestionCheckpointSaved) {
            this.handleLiveInterruption();
            this.liveQuestionCheckpointSaved = true;
          }
        },

        onOutputTranscript: (text) => {
          if (!isCurrent()) return;

          this.liveTeacherTranscript.set(text);

          if (text.trim()) {
            this.playbackState.set('answering');
          }
        },

        onTurnComplete: () => {
          if (!isCurrent()) {
            return;
          }

          this.completeLiveConversationTurn();
        },

        onError: (error) => {
          if (!isCurrent()) return;
          this.liveModeError.set(error.message);
        },
      });

      if (!isCurrent()) return;

      this.teacherVoice.stop();
      this.studentSpeech.stop();

      // Send the current lesson and checkpoint.
      this.sendCurrentLessonToLive();

      this.liveModeEnabled.set(true);

      await this.geminiLive.startMicrophone();
    } catch (error) {
      if (!isCurrent()) return;

      this.geminiLive.disconnect();
      this.liveModeEnabled.set(false);

      this.liveModeError.set(
        error instanceof Error ? error.message : 'Unable to start Gemini Live.',
      );

      if (this.checkpoint) {
        this.playbackState.set('waiting-for-student');
      }
    } finally {
      if (isCurrent()) {
        this.liveModeLoading.set(false);
      }
    }
  }

  disableLiveMode(): void {
    ++this.liveSessionVersion;

    this.geminiLive.disconnect();

    this.liveModeEnabled.set(false);
    this.liveModeLoading.set(false);

    this.liveQuestionCheckpointSaved = false;

    this.liveStudentTranscript.set('');
    this.liveTeacherTranscript.set('');

    if (this.playbackState() === 'listening' || this.playbackState() === 'answering') {
      this.playbackState.set('waiting-for-student');
    }
  }

  private handleLiveInterruption(): void {
    if (!this.liveModeEnabled() || this.destroyed) {
      return;
    }

    const state = this.playbackState();

    if (state === 'teaching' || state === 'paused') {
      this.preserveCheckpoint(this.captureCheckpoint());

      ++this.operationId;

      this.cancelLiveCode();

      this.teacherVoice.stop();
      this.studentSpeech.stop();

      this.activeTeachingEvent.set(null);
    }

    this.playbackState.set('listening');
  }

  async toggleLiveMicrophone(): Promise<void> {
    if (!this.liveModeEnabled() || this.liveModeLoading() || this.destroyed) {
      return;
    }

    const sessionVersion = this.liveSessionVersion;

    this.liveModeError.set('');

    try {
      if (this.geminiLive.listening()) {
        this.geminiLive.stopMicrophone();

        if (this.playbackState() === 'listening') {
          this.playbackState.set('waiting-for-student');
        }

        return;
      }

      await this.geminiLive.startMicrophone();

      if (this.destroyed || sessionVersion !== this.liveSessionVersion) {
        return;
      }
    } catch (error) {
      if (this.destroyed || sessionVersion !== this.liveSessionVersion) {
        return;
      }
      this.liveModeError.set(
        error instanceof Error ? error.message : 'Unable to change microphone state.',
      );
    }
  }

  toggleCaptions(): void {
    this.captionsEnabled.update((enabled) => !enabled);

    if (this.captionsEnabled()) {
      requestAnimationFrame(() => {
        if (!this.destroyed && this.captionsEnabled()) {
          this.scrollToActiveCaption();
        }
      });
    }
  }

  private startLessonAutomatically(lessonId: number): void {
    if (this.detailedTheoryOpen()) {
      return;
    }

    if (!this.autoStartTeaching()) {
      return;
    }

    if (this.autoStartedLessons.has(lessonId)) {
      return;
    }

    if (this.destroyed) {
      return;
    }

    const lesson = this.lessonService.getLesson(lessonId);

    if (!lesson || lesson.steps.length === 0) {
      return;
    }

    if (!this.currentStep()) {
      return;
    }

    if (this.playbackState() !== 'idle') {
      return;
    }

    this.autoStartedLessons.add(lessonId);

    if (this.liveModeEnabled() && this.geminiLive.connected()) {
      return;
    }

    if (this.teacherVoice.supported()) {
      this.startSpeaking();
    }
  }

  openDetailedTheory(): void {
    if (this.destroyed || this.detailedTheoryOpen() || this.detailedTheoryDisabled()) {
      return;
    }

    const classroomState = this.playbackState();

    this.resetDetailedTheorySession();

    if (classroomState === 'teaching' || classroomState === 'paused') {
      this.theoryClassroomCheckpoint = this.captureCheckpoint();

      this.theoryResumeClassroomOnClose = classroomState === 'teaching';

      this.theoryClassroomInterrupted.set(this.theoryClassroomCheckpoint !== null);

      ++this.operationId;

      this.cancelLiveCode();

      this.studentSpeech.stop();

      this.teacherVoice.stop();

      this.activeTeachingEvent.set(null);

      this.preserveCheckpoint(this.theoryClassroomCheckpoint);

      this.playbackState.set('waiting-for-student');
    }

    this.classroomTheory.clearFeedback();

    this.notesOpen.set(false);

    this.detailedTheoryOpen.set(true);
  }

  async saveDetailedTheory(theory: LessonTheoryResponse): Promise<void> {
    const lesson = this.lesson();
    const step = this.currentStep();

    if (!lesson || !step || theory.lessonId !== lesson.id || theory.stepId !== step.id) {
      return;
    }

    await this.classroomTheory.saveToNotes(lesson.chapterId, theory);
  }

  teachDetailedTheory(theory: LessonTheoryResponse): void {
    if (this.destroyed || !this.theoryTeachingEnabled()) {
      return;
    }

    const lesson = this.lesson();

    const step = this.currentStep();

    if (!lesson || !step || theory.lessonId !== lesson.id || theory.stepId !== step.id) {
      return;
    }

    const sentences = Array.isArray(theory.content.teachingSentences)
      ? theory.content.teachingSentences
          .filter((sentence): sentence is string => typeof sentence === 'string')
          .map((sentence) => sentence.trim())
          .filter(Boolean)
      : [];

    if (!sentences.length) {
      this.theoryPlaybackError.set('No spoken explanation is available for this theory.');

      this.theoryPlaybackState.set('error');

      return;
    }

    this.theoryTeachingSentences.set(sentences);

    this.teacherVoice.unlockAudio();

    this.teacherVoice.startAudioFromUserGesture();

    this.startTheoryNarration(0);
  }

  private startTheoryNarration(fromSentenceIndex = 0): void {
    if (this.destroyed || !this.theoryTeachingEnabled()) {
      return;
    }

    const sentences = this.theoryTeachingSentences();

    if (!sentences.length) {
      return;
    }

    const startIndex = Math.max(
      0,

      Math.min(fromSentenceIndex, sentences.length - 1),
    );

    const operation = ++this.theoryPlaybackOperation;

    this.teacherVoice.stop();

    this.theoryPlaybackError.set('');

    this.theoryActiveSentenceIndex.set(startIndex - 1);

    this.theoryPlaybackState.set('loading');

    const remainingSentences = sentences.slice(startIndex);

    this.teacherVoice.speakSentences(
      remainingSentences,

      (reason) => {
        if (
          this.destroyed ||
          !this.detailedTheoryOpen() ||
          operation !== this.theoryPlaybackOperation
        ) {
          return;
        }

        if (reason === 'completed') {
          this.theoryActiveSentenceIndex.set(sentences.length - 1);

          this.theoryPlaybackState.set('completed');

          return;
        }

        if (reason === 'error') {
          this.theoryPlaybackError.set(
            'Ish could not finish the spoken explanation. Please try again.',
          );

          this.theoryPlaybackState.set('error');

          return;
        }

        this.theoryPlaybackState.set('idle');
      },

      (sentenceIndex) => {
        if (
          this.destroyed ||
          !this.detailedTheoryOpen() ||
          operation !== this.theoryPlaybackOperation
        ) {
          return;
        }

        const absoluteIndex = startIndex + sentenceIndex;

        if (absoluteIndex < 0 || absoluteIndex >= sentences.length) {
          return;
        }

        this.theoryActiveSentenceIndex.set(absoluteIndex);

        this.theoryPlaybackState.set('teaching');
      },
    );
  }

  private theoryResumeSentenceIndex = 0;

  pauseDetailedTheory(): void {
    const state = this.theoryPlaybackState();

    if (!this.detailedTheoryOpen() || (state !== 'teaching' && state !== 'loading')) {
      return;
    }

    this.theoryResumeSentenceIndex = Math.max(0, this.theoryActiveSentenceIndex());

    ++this.theoryPlaybackOperation;

    this.teacherVoice.stop();

    this.theoryPlaybackState.set('paused');
  }

  resumeDetailedTheory(): void {
    if (!this.theoryTeachingEnabled() || this.theoryPlaybackState() !== 'paused') {
      return;
    }

    this.teacherVoice.unlockAudio();

    this.teacherVoice.startAudioFromUserGesture();

    this.startTheoryNarration(this.theoryResumeSentenceIndex);
  }

  restartDetailedTheory(): void {
    if (!this.theoryTeachingEnabled() || !this.theoryTeachingSentences().length) {
      return;
    }

    this.theoryResumeSentenceIndex = 0;

    this.teacherVoice.unlockAudio();

    this.teacherVoice.startAudioFromUserGesture();

    this.startTheoryNarration(0);
  }

  stopDetailedTheory(): void {
    if (!this.detailedTheoryOpen()) {
      return;
    }

    ++this.theoryPlaybackOperation;

    this.teacherVoice.stop();

    this.theoryResumeSentenceIndex = 0;

    this.theoryActiveSentenceIndex.set(-1);

    this.theoryPlaybackError.set('');

    this.theoryPlaybackState.set('idle');
  }

  private resetDetailedTheorySession(): void {
    ++this.theoryPlaybackOperation;

    this.theoryPlaybackState.set('idle');

    this.theoryActiveSentenceIndex.set(-1);

    this.theoryPlaybackError.set('');

    this.theoryTeachingSentences.set([]);

    this.theoryClassroomInterrupted.set(false);

    this.theoryResumeSentenceIndex = 0;

    this.theoryClassroomCheckpoint = null;

    this.theoryResumeClassroomOnClose = false;
  }

  closeDetailedTheory(): void {
    if (!this.detailedTheoryOpen()) {
      return;
    }

    const checkpoint = this.theoryClassroomCheckpoint;

    const shouldResume = this.theoryResumeClassroomOnClose;

    this.stopDetailedTheory();

    this.detailedTheoryOpen.set(false);

    this.classroomTheory.clearFeedback();

    this.resetDetailedTheorySession();

    if (this.destroyed) {
      return;
    }

    if (!this.checkpointIsValid(checkpoint)) {
      this.checkpoint = null;

      this.playbackState.set('idle');

      return;
    }

    this.checkpoint = checkpoint;

    if (shouldResume) {
      this.teacherVoice.unlockAudio();

      this.teacherVoice.startAudioFromUserGesture();

      this.resumeOrIdle();

      return;
    }

    this.playbackState.set('paused');
  }

  readonly isProgrammingLesson = computed(() => {
    const lesson = this.lesson();

    const config = this.workspaceConfig();

    if (!lesson) {
      return false;
    }

    if (config?.workspaceType === 'CODE') {
      return true;
    }

    if (this.hasGeneratedCodeVisual()) {
      return true;
    }

    const subject = lesson.subject?.trim().toLowerCase() ?? '';

    const programmingSubjectPattern =
      /\b(programming|coding|software|computer science|java|python|javascript|typescript|sql|oracle|database|angular|react|spring|html|css|web development|data structures|algorithms|machine learning|artificial intelligence)\b/;

    return programmingSubjectPattern.test(subject);
  });

  // ============================================
  // AI CODING PRACTICE STATE
  // ============================================

  readonly codingPracticeDifficulties = CODING_PRACTICE_DIFFICULTIES;

  readonly codingPracticeDifficulty = signal<CodingPracticeDifficulty>('BEGINNER');

  readonly codingPracticeTab = signal<CodingPracticeExerciseTab>('PROBLEM');

  // ============================================
  // PRACTICE MODE PER STEP AND LANGUAGE
  // ============================================

  private readonly codingPracticeModes = signal<Record<string, CodingPracticeMode>>({});

  readonly codingPracticeMode = computed<CodingPracticeMode>(() => {
    const key = this.studentPracticeKey();

    if (!key) {
      return 'FREE_PRACTICE';
    }

    return this.codingPracticeModes()[key] ?? 'FREE_PRACTICE';
  });

  // ============================================
  // SELECTED EXERCISES
  // ============================================

  private readonly codingPracticeExercises = signal<Record<string, CodingPracticeExerciseResponse>>(
    {},
  );

  readonly codingPracticeExercise = computed<CodingPracticeExerciseResponse | null>(() => {
    const key = this.studentPracticeKey();

    if (!key) {
      return null;
    }

    return this.codingPracticeExercises()[key] ?? null;
  });

  // ============================================
  // INDEPENDENT EXERCISE CODE DRAFTS
  // ============================================

  private readonly codingExerciseDrafts = signal<Record<number, string>>({});

  // ============================================
  // API REQUEST CONTEXT
  // ============================================

  private codingPracticeRequestId = 0;

  private codingPracticeHistoryRequestId = 0;

  private readonly codingPracticeRequestKey = signal<string | null>(null);

  private readonly codingPracticeRequestState = signal<CodingPracticeExerciseState>('IDLE');

  private readonly codingPracticeRequestError = signal('');

  // ============================================
  // CURRENT EXERCISE STATE
  // ============================================

  readonly codingPracticeState = computed<CodingPracticeExerciseState>(() => {
    const key = this.studentPracticeKey();

    if (key && this.codingPracticeRequestKey() === key) {
      const state = this.codingPracticeRequestState();

      if (state !== 'IDLE') {
        return state;
      }
    }

    return this.codingPracticeExercise() ? 'READY' : 'IDLE';
  });

  readonly codingPracticeError = computed(() => {
    return this.codingPracticeRequestKey() === this.studentPracticeKey()
      ? this.codingPracticeRequestError()
      : '';
  });

  // ============================================
  // LOADING STATE
  // ============================================

  readonly codingPracticeBusy = computed(() => {
    const state = this.codingPracticeRequestState();

    return state === 'GENERATING' || state === 'LOADING';
  });

  readonly codingPracticeGenerating = computed(() => {
    return this.codingPracticeState() === 'GENERATING';
  });

  readonly codingPracticeCanGenerate = computed(() => {
    return (
      this.studentPracticeAvailable() &&
      !this.codingPracticeBusy() &&
      isCodingExerciseLanguage(this.studentPracticeLanguage())
    );
  });

  // ============================================
  // EXERCISE HISTORY
  // ============================================

  private readonly codingPracticeHistoryPages = signal<
    Record<string, CodingPracticeExercisePageResponse>
  >({});

  private readonly codingPracticeHistoryLoadingKey = signal<string | null>(null);

  private readonly codingPracticeHistoryErrorKey = signal<string | null>(null);

  private readonly codingPracticeHistoryErrorMessage = signal('');

  readonly codingPracticeHistory = computed<CodingPracticeExercisePageResponse | null>(() => {
    const key = this.studentPracticeStepKey();

    if (!key) {
      return null;
    }

    return this.codingPracticeHistoryPages()[key] ?? null;
  });

  readonly codingPracticeHistoryLoading = computed(() => {
    const key = this.studentPracticeStepKey();

    return key !== null && this.codingPracticeHistoryLoadingKey() === key;
  });

  readonly codingPracticeHistoryError = computed(() => {
    return this.codingPracticeHistoryErrorKey() === this.studentPracticeStepKey()
      ? this.codingPracticeHistoryErrorMessage()
      : '';
  });

  onPracticeWorkspaceChanged(practicing: boolean): void {
    this.practiceWorkspaceActive.set(practicing);

    if (this.destroyed) {
      return;
    }

    if (!practicing) {
      // Do not automatically resume speech.
      // The student can explicitly continue teaching.

      return;
    }

    if (this.playbackState() !== 'teaching') {
      return;
    }

    this.preserveCheckpoint(this.captureCheckpoint());

    ++this.operationId;

    this.cancelLiveCode();

    this.teacherVoice.stop();

    this.activeTeachingEvent.set(null);

    this.playbackState.set('waiting-for-student');
  }
}
