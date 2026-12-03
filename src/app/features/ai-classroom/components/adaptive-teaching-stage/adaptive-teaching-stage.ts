import { runIsolatedJavaScript } from './practice-runner';
import {
  Component,
  DestroyRef,
  inject,
  computed,
  input,
  linkedSignal,
  effect,
  untracked,
  output,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { CODING_PRACTICE_DIFFICULTIES } from '../../../../core/models/coding-practice';

import type {
  CodingPracticeMode,
  CodingPracticeDifficulty,
  CodingPracticeExerciseTab,
  CodingPracticeExerciseResponse,
  CodingPracticeExercisePageResponse,
  CodingPracticeExerciseState,
} from '../../../../core/models/coding-practice';

import { MatFormFieldModule } from '@angular/material/form-field';
import { VisualAction } from '../../../../core/models/teaching-event';

import { LessonWorkspaceConfig } from '../../../../core/services/classroom-workspace';

import { MonacoWorkspace, CodeLanguage } from '../monaco-workspace/monaco-workspace';

import { LessonVisual, DiagramAction, LessonVisualSpec } from '../../lesson-visual/lesson-visual';

import { AiWhiteboard } from '../ai-whiteboard/ai-whiteboard';

import { WhiteboardAction } from '../../../../core/services/lesson-whiteboard-api';

// ==========================================
// TEACHING WORKSPACE MODELS
// ==========================================

export type TeachingStageMode =
  'AUTO' | 'CODE_STUDIO' | 'WHITEBOARD' | 'VISUAL' | 'DATA' | 'PRACTICE' | 'PRESENTATION';

interface TeachingWorkspaceOption {
  mode: TeachingStageMode;
  label: string;
  icon: string;
  available: boolean;
}

export type PracticeResultTab = 'CONSOLE' | 'TEST_CASES' | 'AI_FEEDBACK';

export type PracticeExecutionStatus = 'IDLE' | 'RUNNING' | 'COMPLETED' | 'ERROR';

export interface PracticeExecutionResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  executionTimeMs: number | null;
}

export interface PracticeTestResult {
  id: string;
  name: string;
  passed: boolean;
  expectedOutput: string;
  actualOutput: string;
  message?: string;
}

export interface PracticeAiFeedback {
  summary: string;
  strengths: string[];
  improvements: string[];
  explanation: string;
}

@Component({
  selector: 'app-adaptive-teaching-stage',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    MatIconModule,
    MatSelectModule,
    MatFormFieldModule,
    LessonVisual,
    MonacoWorkspace,
    AiWhiteboard,
  ],
  templateUrl: './adaptive-teaching-stage.html',
  styleUrl: './adaptive-teaching-stage.scss',
})
export class AdaptiveTeachingStage {
  // ==========================================
  // WORKSPACE CONFIGURATION
  // ==========================================

  readonly workspace = input.required<LessonWorkspaceConfig>();

  readonly whiteboardPlaybackStatus = input<'idle' | 'teaching' | 'paused' | 'answering'>('idle');

  readonly hasWhiteboard = computed(() => {
    return (
      this.visualSpec()?.type === 'whiteboard' ||
      this.whiteboardActions().length > 0 ||
      this.workspace().workspaceType === 'WHITEBOARD'
    );
  });

  readonly practiceCode = input<string>('');

  readonly practiceEnabled = input<boolean>(false);

  readonly practiceModified = input<boolean>(false);
  readonly lessonId = input<number | null>(null);

  readonly stepId = input<number | null>(null);
  // ============================================
  // AI CODING EXERCISE INPUTS
  // ============================================

  readonly exerciseMode = input<CodingPracticeMode>('FREE_PRACTICE');

  readonly exerciseDifficulty = input<CodingPracticeDifficulty>('BEGINNER');

  readonly exerciseTab = input<CodingPracticeExerciseTab>('PROBLEM');

  readonly exercise = input<CodingPracticeExerciseResponse | null>(null);

  readonly exerciseState = input<CodingPracticeExerciseState>('IDLE');

  readonly exerciseBusy = input(false);

  readonly exerciseCanGenerate = input(false);

  readonly exerciseError = input('');

  // ============================================
  // EXERCISE HISTORY INPUTS
  // ============================================

  readonly exerciseHistory = input<CodingPracticeExercisePageResponse | null>(null);

  readonly exerciseHistoryLoading = input(false);

  readonly exerciseHistoryError = input('');

  // ============================================
  // EXERCISE OPTIONS
  // ============================================

  readonly exerciseDifficulties = CODING_PRACTICE_DIFFICULTIES;

  readonly exerciseTabs: ReadonlyArray<{
    value: CodingPracticeExerciseTab;
    label: string;
    icon: string;
  }> = [
    {
      value: 'PROBLEM',
      label: 'Problem',
      icon: 'description',
    },
    {
      value: 'HINTS',
      label: 'Hints',
      icon: 'lightbulb',
    },
    {
      value: 'HISTORY',
      label: 'History',
      icon: 'history',
    },
  ];

  readonly exerciseGenerating = computed(() => this.exerciseState() === 'GENERATING');

  readonly exerciseLoading = computed(() => this.exerciseState() === 'LOADING');
  // ============================================
  // AI CODING EXERCISE OUTPUTS
  // ============================================

  readonly exerciseModeChanged = output<CodingPracticeMode>();

  readonly exerciseDifficultyChanged = output<CodingPracticeDifficulty>();

  readonly exerciseTabChanged = output<CodingPracticeExerciseTab>();

  readonly exerciseGenerate = output<void>();

  readonly exerciseOpen = output<number>();

  readonly exerciseErrorDismiss = output<void>();

  readonly exerciseHistoryRefresh = output<void>();

  readonly exerciseHistoryPrevious = output<void>();

  readonly exerciseHistoryNext = output<void>();

  readonly practiceWorkspaceChanged = output<boolean>();

  onExerciseModeChanged(mode: CodingPracticeMode): void {
    if (!this.practiceAvailable() || this.exerciseBusy() || this.exerciseMode() === mode) {
      return;
    }

    this.exerciseModeChanged.emit(mode);
  }

  onExerciseDifficultyChanged(difficulty: CodingPracticeDifficulty): void {
    if (this.exerciseBusy()) {
      return;
    }

    this.exerciseDifficultyChanged.emit(difficulty);
  }

  onExerciseTabChanged(tab: CodingPracticeExerciseTab): void {
    this.exerciseTabChanged.emit(tab);
  }

  onGenerateExercise(): void {
    if (!this.exerciseCanGenerate() || this.exerciseBusy()) {
      return;
    }

    this.exerciseGenerate.emit();
  }

  onOpenExercise(exerciseId: number): void {
    if (this.exerciseBusy() || !Number.isSafeInteger(exerciseId) || exerciseId <= 0) {
      return;
    }

    this.exerciseOpen.emit(exerciseId);
  }

  formatExerciseDifficulty(difficulty: CodingPracticeDifficulty): string {
    return (
      this.exerciseDifficulties.find((option) => option.value === difficulty)?.label ?? difficulty
    );
  }

  formatExerciseLanguage(language: string): string {
    switch (language) {
      case 'java':
        return 'Java';

      case 'python':
        return 'Python';

      case 'javascript':
        return 'JavaScript';

      case 'typescript':
        return 'TypeScript';

      case 'sql':
        return 'SQL';

      default:
        return language;
    }
  }

  readonly practiceAvailable = computed(() => {
    return this.practiceEnabled();
  });
  // ==========================================
  // STUDENT PRACTICE RESULTS
  // ==========================================

  readonly practiceResultTab = signal<PracticeResultTab>('CONSOLE');

  readonly practiceExecutionStatus = signal<PracticeExecutionStatus>('IDLE');

  readonly practiceExecutionResult = signal<PracticeExecutionResult | null>(null);

  readonly practiceTestResults = signal<PracticeTestResult[]>([]);

  readonly practiceAiFeedback = signal<PracticeAiFeedback | null>(null);

  readonly practiceActionMessage = signal<string>('');

  readonly practiceResultTabs: ReadonlyArray<{
    value: PracticeResultTab;
    label: string;
    icon: string;
  }> = [
    {
      value: 'CONSOLE',
      label: 'Console',
      icon: 'terminal',
    },

    {
      value: 'TEST_CASES',
      label: 'Test Cases',
      icon: 'fact_check',
    },

    {
      value: 'AI_FEEDBACK',
      label: 'Ish Feedback',
      icon: 'auto_awesome',
    },
  ];

  readonly practiceRunning = computed(() => this.practiceExecutionStatus() === 'RUNNING');

  readonly practiceHasCode = computed(() => this.practiceCode().trim().length > 0);

  readonly practiceCanRun = computed(() => {
    return (
      this.practiceAvailable() &&
      this.practiceHasCode() &&
      this.practiceLanguage() === 'javascript' &&
      !this.practiceRunning()
    );
  });

  readonly practiceCanVerify = computed(
    () =>
      this.practiceCanRun() &&
      this.exerciseMode() === 'AI_EXERCISE' &&
      !!this.exercise()?.examples.length,
  );

  readonly practiceCanAskIsh = computed(() => {
    return this.practiceAvailable() && this.practiceHasCode() && !this.practiceRunning();
  });

  readonly practicePassedTests = computed(
    () => this.practiceTestResults().filter((result) => result.passed).length,
  );

  readonly practiceFailedTests = computed(
    () => this.practiceTestResults().filter((result) => !result.passed).length,
  );

  readonly practiceExecutionLabel = computed(() => {
    switch (this.practiceExecutionStatus()) {
      case 'RUNNING':
        return 'Running';

      case 'COMPLETED':
        return 'Execution completed';

      case 'ERROR':
        return 'Execution failed';

      default:
        return 'Ready to practice';
    }
  });

  // ==========================================
  // STUDENT PRACTICE ACTIONS
  // ==========================================

  selectPracticeResultTab(tab: PracticeResultTab): void {
    this.practiceResultTab.set(tab);

    this.practiceActionMessage.set('');
  }

  private executionAbort: AbortController | null = null;
  private readonly executionCleanup = inject(DestroyRef).onDestroy(() =>
    this.executionAbort?.abort(),
  );

  async runPracticeCode(): Promise<void> {
    if (!this.practiceCanRun()) return;
    await this.executePractice(false);
  }

  async verifyPracticeCode(): Promise<void> {
    if (!this.practiceCanVerify()) return;
    await this.executePractice(true);
  }

  private async executePractice(verify: boolean): Promise<void> {
    const controller = new AbortController();
    this.executionAbort = controller;
    const code = this.practiceCode();
    const examples = verify ? (this.exercise()?.examples ?? []).slice(0, 10) : [];
    this.clearPracticeResults();
    this.practiceResultTab.set(verify ? 'TEST_CASES' : 'CONSOLE');
    this.practiceExecutionStatus.set('RUNNING');
    try {
      if (!verify) {
        const result = await runIsolatedJavaScript(code, '', controller.signal);
        if (controller.signal.aborted) return;
        this.practiceExecutionResult.set(result);
        this.practiceExecutionStatus.set(result.exitCode === 0 ? 'COMPLETED' : 'ERROR');
      } else {
        const results: PracticeTestResult[] = [];
        for (const example of examples) {
          const result = await runIsolatedJavaScript(code, example.input, controller.signal);
          if (controller.signal.aborted) return;
          results.push({
            id: String(example.id),
            name: example.name,
            passed: result.exitCode === 0 && result.stdout.trim() === example.expectedOutput.trim(),
            expectedOutput: example.expectedOutput,
            actualOutput: result.stdout,
            message: result.stderr || undefined,
          });
          this.practiceTestResults.set([...results]);
        }
        this.practiceExecutionStatus.set('COMPLETED');
        this.practiceActionMessage.set(
          'Public examples only (up to 10). Read input from the input variable and print using console.log.',
        );
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        this.practiceExecutionStatus.set('ERROR');
        this.practiceActionMessage.set(
          error instanceof Error ? error.message : 'Execution failed.',
        );
      }
    } finally {
      if (this.executionAbort === controller) this.executionAbort = null;
    }
  }

  askIshAboutPracticeCode(): void {
    if (!this.practiceCanAskIsh()) {
      return;
    }

    this.practiceResultTab.set('AI_FEEDBACK');

    // The AI code review service will be
    // connected in Step 10.5.

    this.practiceActionMessage.set('Ish code review is not connected yet.');
  }

  clearPracticeResults(): void {
    if (this.practiceRunning()) {
      return;
    }

    this.practiceExecutionStatus.set('IDLE');

    this.practiceExecutionResult.set(null);

    this.practiceTestResults.set([]);

    this.practiceAiFeedback.set(null);

    this.practiceActionMessage.set('');
  }

  readonly practiceLanguage = input<CodeLanguage>('plaintext');

  readonly practiceLanguageChanged = output<CodeLanguage>();

  readonly practiceLanguages: ReadonlyArray<{
    value: CodeLanguage;
    label: string;
  }> = [
    {
      value: 'java',
      label: 'Java',
    },

    {
      value: 'python',
      label: 'Python',
    },

    {
      value: 'javascript',
      label: 'JavaScript',
    },

    {
      value: 'typescript',
      label: 'TypeScript',
    },

    {
      value: 'sql',
      label: 'SQL',
    },

    {
      value: 'plaintext',
      label: 'Plain Text',
    },
  ];

  onPracticeLanguageChanged(language: CodeLanguage): void {
    if (
      this.activeWorkspace() !== 'PRACTICE' ||
      !this.practiceAvailable() ||
      this.practiceRunning()
    ) {
      return;
    }

    const supported = this.practiceLanguages.some((option) => option.value === language);

    if (!supported) {
      return;
    }

    if (language === this.practiceLanguage()) {
      return;
    }

    this.clearPracticeResults();

    this.practiceLanguageChanged.emit(language);
  }

  readonly practiceReset = output<void>();
  private readonly exerciseContextEffect = effect(() => {
    this.lessonId();

    this.stepId();

    this.exerciseMode();

    this.exercise()?.exerciseId;

    this.practiceLanguage();

    untracked(() => {
      this.executionAbort?.abort();
      this.practiceExecutionStatus.set('IDLE');
      this.clearPracticeResults();
    });
  });
  selectWorkspace(mode: TeachingStageMode): void {
    const option = this.workspaceOptions().find((item) => item.mode === mode);

    if (!option?.available) {
      return;
    }

    const wasPracticing = this.activeWorkspace() === 'PRACTICE';

    this.selectedWorkspace.set(mode);

    const isPracticing = this.activeWorkspace() === 'PRACTICE';

    if (wasPracticing !== isPracticing) {
      this.practiceWorkspaceChanged.emit(isPracticing);
    }
  }

  followTeacher(): void {
    this.selectWorkspace('AUTO');
  }

  readonly subject = input.required<string>();

  readonly stepTitle = input.required<string>();

  readonly teachingCue = input<number>(-1);

  readonly visualSpec = input<LessonVisualSpec | null>(null);

  readonly hasVisual = computed(() => {
    const visual = this.visualSpec();

    return visual !== null && visual.type !== 'none';
  });

  readonly hasCodeVisual = computed(() => {
    const visual = this.visualSpec();

    return visual?.type === 'code' && !!visual.code?.trim();
  });

  readonly hasDataVisual = computed(() => {
    const type = this.visualSpec()?.type;

    return type === 'table' || type === 'chart' || type === 'timeline';
  });

  readonly hasConceptVisual = computed(() => {
    const type = this.visualSpec()?.type;

    return (
      type === 'diagram' ||
      type === 'flowchart' ||
      type === 'graph' ||
      type === 'equation' ||
      type === 'image'
    );
  });

  // ==========================================
  // EXISTING DIAGRAM ACTIONS
  // ==========================================

  readonly diagramActions = input<DiagramAction[]>([]);

  readonly visualAction = input<VisualAction>('reset-visual');

  readonly visualValue = input<number>(0);

  // ==========================================
  // MONACO CODE WORKSPACE
  // ==========================================

  readonly code = input<string>('');

  readonly codeLanguage = input<CodeLanguage>('java');

  readonly highlightedCodeLine = input<number | null>(null);

  readonly codeChanged = output<string>();

  readonly hasMonacoCode = computed(() => this.code().trim().length > 0);

  readonly whiteboardActions = input<WhiteboardAction[]>([]);

  readonly whiteboardSentenceIndex = input<number>(-1);

  readonly whiteboardLoading = input<boolean>(false);

  readonly whiteboardError = input<string>('');

  readonly automaticWorkspace = computed<TeachingStageMode>(() => {
    const visual = this.visualSpec();

    const workspace = this.workspace();

    if (visual?.type === 'whiteboard') {
      return 'WHITEBOARD';
    }

    if (this.hasCodeVisual()) {
      return 'CODE_STUDIO';
    }

    if (this.hasDataVisual()) {
      return 'DATA';
    }

    if (this.hasConceptVisual()) {
      return 'VISUAL';
    }

    switch (workspace.workspaceType) {
      case 'CODE':
        return 'CODE_STUDIO';

      case 'WHITEBOARD':
        return 'WHITEBOARD';

      case 'DIAGRAM':
        return this.hasConceptVisual() ? 'VISUAL' : 'PRESENTATION';

      case 'SLIDES':
        return 'PRESENTATION';

      default:
        return 'PRESENTATION';
    }
  });

  readonly selectedWorkspace = linkedSignal<TeachingStageMode>(() => {
    this.workspace().lessonId;
    this.stepTitle();
    this.visualSpec();

    return 'AUTO';
  });

  readonly followingTeacher = computed(() => this.selectedWorkspace() === 'AUTO');

  // ==========================================
  // AVAILABLE WORKSPACES
  // ==========================================

  readonly workspaceOptions = computed<TeachingWorkspaceOption[]>(() => [
    {
      mode: 'AUTO',
      label: 'Follow Ish',
      icon: 'auto_awesome',
      available: true,
    },

    {
      mode: 'WHITEBOARD',
      label: 'Whiteboard',
      icon: 'draw',
      available: this.hasWhiteboard(),
    },

    {
      mode: 'CODE_STUDIO',
      label: 'Code Studio',
      icon: 'code',
      available:
        this.hasCodeVisual() || this.hasMonacoCode() || this.workspace().workspaceType === 'CODE',
    },

    {
      mode: 'VISUAL',
      label: 'Visuals',
      icon: 'account_tree',
      available: this.hasConceptVisual(),
    },

    {
      mode: 'DATA',
      label: 'Data',
      icon: 'bar_chart',
      available: this.hasDataVisual(),
    },

    {
      mode: 'PRACTICE',
      label: 'Coding Practice',
      icon: 'terminal',
      available: this.practiceAvailable(),
    },
  ]);

  readonly activeWorkspace = computed<TeachingStageMode>(() => {
    const selected = this.selectedWorkspace();

    if (selected === 'AUTO') {
      return this.automaticWorkspace();
    }

    const option = this.workspaceOptions().find((item) => item.mode === selected);

    // If a manually selected workspace is no
    // longer available, return to the teacher's
    // recommended workspace.

    return option?.available ? selected : this.automaticWorkspace();
  });

  // ==========================================
  // WORKSPACE DISPLAY
  // ==========================================

  readonly workspaceTitle = computed(() => {
    switch (this.activeWorkspace()) {
      case 'CODE_STUDIO':
        return 'Ish Code Studio';

      case 'WHITEBOARD':
        return 'AI Teaching Whiteboard';

      case 'VISUAL':
        switch (this.visualSpec()?.type) {
          case 'graph':
            return 'Graph Explanation';

          case 'equation':
            return 'Equation Walkthrough';

          case 'flowchart':
            return 'Process Flowchart';

          case 'image':
            return 'Visual Reference';

          default:
            return 'Visual Explanation';
        }

      case 'DATA':
        switch (this.visualSpec()?.type) {
          case 'table':
            return 'Data Comparison';

          case 'chart':
            return 'Chart Explanation';

          case 'timeline':
            return 'Interactive Timeline';

          default:
            return 'Data Workspace';
        }

      case 'PRACTICE':
        return 'Write your own code, experiment with concepts and practice what you have learned.';

      default:
        return 'Lesson Presentation';
    }
  });

  readonly workspaceIcon = computed(() => {
    switch (this.activeWorkspace()) {
      case 'CODE_STUDIO':
        return 'code';

      case 'WHITEBOARD':
        return 'draw';

      case 'VISUAL':
        switch (this.visualSpec()?.type) {
          case 'graph':
            return 'show_chart';

          case 'equation':
            return 'functions';

          case 'image':
            return 'image';

          default:
            return 'account_tree';
        }

      case 'DATA':
        switch (this.visualSpec()?.type) {
          case 'table':
            return 'table_chart';

          case 'timeline':
            return 'timeline';

          default:
            return 'bar_chart';
        }

      case 'PRACTICE':
        return 'edit_note';

      default:
        return 'school';
    }
  });

  readonly workspaceDescription = computed(() => {
    switch (this.activeWorkspace()) {
      case 'CODE_STUDIO':
        return 'Follow Ish as he explains the code step by step.';

      case 'WHITEBOARD':
        return 'Follow drawings and worked examples as the lesson progresses.';

      case 'VISUAL':
        return 'Understand the concept through a visual explanation.';

      case 'DATA':
        return 'Explore relationships, comparisons and important information.';

      case 'PRACTICE':
        return 'Experiment with the code and apply what you have learned.';

      default:
        return 'Focus on Ish’s explanation of the current concept.';
    }
  });

  onCodeChanged(code: string): void {
    if (
      this.activeWorkspace() !== 'PRACTICE' ||
      !this.practiceAvailable() ||
      this.practiceRunning()
    ) {
      return;
    }

    if (code === this.practiceCode()) {
      return;
    }

    this.clearPracticeResults();

    this.codeChanged.emit(code);
  }

  onPracticeReset(): void {
    if (
      this.activeWorkspace() !== 'PRACTICE' ||
      !this.practiceAvailable() ||
      this.practiceRunning()
    ) {
      return;
    }

    this.clearPracticeResults();

    this.practiceReset.emit();
  }
}
