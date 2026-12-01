import {
  Component,
  inject,
  signal,
  computed,
  OnInit
} from '@angular/core';
import { BackButton } from '../../../shared/components/back-button/back-button';
import { FormsModule } from '@angular/forms';

import {
  Router,
  RouterLink
} from '@angular/router';

import { firstValueFrom } from 'rxjs';

import {
  IshLearningPlanHandoffService,
  IshLearningPlanIntent
} from '../../../core/services/ish-learning-plan-handoff';

import {
  BuilderDetails,
  BuilderMessage,
  CourseBuilderService
} from '../../../core/services/course-builder';

import {
  CustomLearningPathService
} from '../../../core/services/custom-learning-path';

import {
  LearningPathService,
  GenerateLearningPathRequest
} from '../../../core/services/learning-path';

import {
  CourseDraft,
  CourseLevel
} from '../../../core/models/custom-learning-path';


// ============================================
// LEARNING PREFERENCES
// ============================================

interface LearningPreferences {
  learningObjective: string | null;
  existingKnowledge: string[];
  preferredTopics: string[];
  excludedTopics: string[];
  preferences: Record<string, string>;
}


// ============================================
// COURSE BUILDER
// ============================================

@Component({
  selector: 'app-course-builder-page',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    BackButton
  ],
  templateUrl: './course-builder.html',
  styleUrl: './course-builder.scss'
})
export class CourseBuilderPage implements OnInit {

  private readonly router = inject(Router);

  private readonly planHandoff =
    inject(IshLearningPlanHandoffService);

  private readonly builderService =
    inject(CourseBuilderService);

  private readonly courseService =
    inject(CustomLearningPathService);

  private readonly learningPathApi =
    inject(LearningPathService);


  // ============================================
  // CHAT STATE
  // ============================================

  readonly messages = signal<BuilderMessage[]>([
    {
      role: 'assistant',
      content:
        'Welcome! I am Ish, your personal AI teacher. ' +
        'Tell me what you would like to learn, ' +
        'your current knowledge level, and what ' +
        'you want to achieve. I will recommend ' +
        'a curriculum and the time needed to learn it.'
    }
  ]);

  messageInput = '';


  // ============================================
  // COURSE STATE
  // ============================================

  readonly draft = signal<CourseDraft | null>(null);

  readonly error = signal('');

  readonly generating = signal(false);

  readonly saving = signal(false);

  readonly showConfirmModal = signal(false);

  private generationId = 0;


  // ============================================
  // LEARNING REQUIREMENTS
  // ============================================

  details: BuilderDetails = {
    goal: '',
    topic: '',
    level: null,
    durationWeeks: null,
    hoursPerDay: null
  };

  learningPreferences: LearningPreferences = {
    learningObjective: null,
    existingKnowledge: [],
    preferredTopics: [],
    excludedTopics: [],
    preferences: {}
  };


  // ============================================
  // PERSONALIZED STUDY SCHEDULE
  // ============================================

  readonly selectedHoursPerDay =
    signal<number>(1);

  readonly selectedStudyDaysPerWeek =
    signal<number>(5);

  readonly selectedTargetWeeks =
    signal<number | null>(null);

  readonly scheduleConfirmed =
    signal(false);


  readonly dailyStudyOptions = [
    {
      label: '30 minutes',
      value: 0.5
    },
    {
      label: '1 hour',
      value: 1
    },
    {
      label: '1.5 hours',
      value: 1.5
    },
    {
      label: '2 hours',
      value: 2
    },
    {
      label: '3 hours',
      value: 3
    },
    {
      label: '4 hours',
      value: 4
    },
    {
      label: '5 hours',
      value: 5
    },
    {
      label: '6 hours',
      value: 6
    },
    {
      label: '8 hours',
      value: 8
    },
    {
      label: '10 hours',
      value: 10
    },
    {
      label: '12 hours',
      value: 12
    }
  ];

  readonly studyDaysOptions = [
    1, 2, 3, 4, 5, 6, 7
  ];


  // ============================================
  // CURRICULUM STATISTICS
  // ============================================

  readonly totalModules = computed(() => {

    return this.draft()?.modules.length ?? 0;
  });

  readonly totalLessons = computed(() => {

    const draft = this.draft();

    if (!draft) {
      return 0;
    }

    return draft.modules.reduce(
      (total, module) =>
        total + module.lessons.length,
      0
    );
  });


  // ============================================
  // LEARNING TIME BREAKDOWN
  // ============================================

  readonly totalTeachingMinutes = computed(() => {

    const draft = this.draft();

    if (!draft) {
      return 0;
    }

    if (
      this.isValidMinutes(
        draft.totalTeachingMinutes
      )
    ) {
      return draft.totalTeachingMinutes!;
    }

    return draft.modules.reduce(
      (total, module) =>
        total + module.lessons.reduce(
          (lessonTotal, lesson) =>
            lessonTotal +
            this.safeMinutes(
              lesson.estimatedTeachingMinutes
            ),
          0
        ),
      0
    );
  });


  readonly totalPracticeMinutes = computed(() => {

    const draft = this.draft();

    if (!draft) {
      return 0;
    }

    if (
      this.isValidMinutes(
        draft.totalPracticeMinutes
      )
    ) {
      return draft.totalPracticeMinutes!;
    }

    return draft.modules.reduce(
      (total, module) =>
        total + module.lessons.reduce(
          (lessonTotal, lesson) =>
            lessonTotal +
            this.safeMinutes(
              lesson.estimatedPracticeMinutes
            ),
          0
        ),
      0
    );
  });


  readonly totalRevisionMinutes = computed(() => {

    return this.safeMinutes(
      this.draft()?.estimatedRevisionMinutes
    );
  });


  readonly totalAssessmentMinutes = computed(() => {

    return this.safeMinutes(
      this.draft()?.estimatedAssessmentMinutes
    );
  });


  readonly totalProjectMinutes = computed(() => {

    return this.safeMinutes(
      this.draft()?.estimatedProjectMinutes
    );
  });


  readonly totalEstimatedMinutes = computed(() => {

    const draft = this.draft();

    if (!draft) {
      return 0;
    }

    if (
      this.isValidMinutes(
        draft.totalEstimatedMinutes
      ) &&
      draft.totalEstimatedMinutes! > 0
    ) {
      return draft.totalEstimatedMinutes!;
    }

    return (
      this.totalTeachingMinutes() +
      this.totalPracticeMinutes() +
      this.totalRevisionMinutes() +
      this.totalAssessmentMinutes() +
      this.totalProjectMinutes()
    );
  });


  readonly hasLearningEstimate = computed(() => {

    return this.totalEstimatedMinutes() > 0;
  });


  readonly totalEstimatedHours = computed(() => {

    return this.roundHours(
      this.totalEstimatedMinutes() / 60
    );
  });


  readonly teachingHours = computed(() => {

    return this.roundHours(
      this.totalTeachingMinutes() / 60
    );
  });


  readonly practiceHours = computed(() => {

    return this.roundHours(
      this.totalPracticeMinutes() / 60
    );
  });


  readonly revisionHours = computed(() => {

    return this.roundHours(
      this.totalRevisionMinutes() / 60
    );
  });


  readonly assessmentHours = computed(() => {

    return this.roundHours(
      this.totalAssessmentMinutes() / 60
    );
  });


  readonly projectHours = computed(() => {

    return this.roundHours(
      this.totalProjectMinutes() / 60
    );
  });


  // ============================================
  // LEARNING EFFORT BREAKDOWN
  // ============================================

  readonly learningEffortBreakdown = computed(() => {

    const total = this.totalEstimatedMinutes();

    const items = [
      {
        label: 'Classroom teaching',
        icon: 'school',
        minutes: this.totalTeachingMinutes(),
        color: '#03085f'
      },
      {
        label: 'Hands-on practice',
        icon: 'terminal',
        minutes: this.totalPracticeMinutes(),
        color: '#6366f1'
      },
      {
        label: 'Real-world projects',
        icon: 'construction',
        minutes: this.totalProjectMinutes(),
        color: '#0d9488'
      },
      {
        label: 'Revision',
        icon: 'history_edu',
        minutes: this.totalRevisionMinutes(),
        color: '#d97706'
      },
      {
        label: 'Assessments',
        icon: 'quiz',
        minutes: this.totalAssessmentMinutes(),
        color: '#64748b'
      }
    ];

    return items.map(item => ({
      ...item,

      hours: this.roundHours(
        item.minutes / 60
      ),

      percentage: total > 0
        ? Math.min(
            100,
            Math.round(
              item.minutes / total * 100
            )
          )
        : 0
    }));
  });


  // ============================================
  // SCHEDULE CALCULATIONS
  // ============================================

  readonly dailyStudyMinutes = computed(() => {

    return Math.round(
      this.selectedHoursPerDay() * 60
    );
  });


  readonly weeklyStudyMinutes = computed(() => {

    return (
      this.dailyStudyMinutes() *
      this.selectedStudyDaysPerWeek()
    );
  });


  readonly weeklyStudyHours = computed(() => {

    return this.roundHours(
      this.weeklyStudyMinutes() / 60
    );
  });


  readonly recommendedDurationWeeks =
    computed(() => {

      const total = this.totalEstimatedMinutes();

      const weeklyMinutes =
        this.weeklyStudyMinutes();

      if (total <= 0 || weeklyMinutes <= 0) {
        return 0;
      }

      return Math.max(
        1,
        Math.ceil(
          total / weeklyMinutes
        )
      );
    });


  readonly estimatedStudyDays = computed(() => {

    const total = this.totalEstimatedMinutes();

    const dailyMinutes =
      this.dailyStudyMinutes();

    if (total <= 0 || dailyMinutes <= 0) {
      return 0;
    }

    return Math.ceil(
      total / dailyMinutes
    );
  });


  readonly estimatedDurationMonths =
    computed(() => {

      return Number(
        (
          this.recommendedDurationWeeks() /
          4.345
        ).toFixed(1)
      );
    });


  readonly effectiveDurationWeeks =
    computed(() => {

      return (
        this.selectedTargetWeeks() ??
        this.recommendedDurationWeeks()
      );
    });


  // ============================================
  // OPTIONAL TARGET DURATION
  // ============================================

  readonly targetAvailableMinutes =
    computed(() => {

      const target =
        this.selectedTargetWeeks();

      if (target === null) {
        return null;
      }

      return (
        target *
        this.weeklyStudyMinutes()
      );
    });


  readonly targetAvailableHours =
    computed(() => {

      const minutes =
        this.targetAvailableMinutes();

      if (minutes === null) {
        return null;
      }

      return this.roundHours(
        minutes / 60
      );
    });


  readonly scheduleConflict = computed(() => {

    const available =
      this.targetAvailableMinutes();

    if (
      available === null ||
      !this.hasLearningEstimate()
    ) {
      return false;
    }

    return (
      available <
      this.totalEstimatedMinutes()
    );
  });


  readonly additionalHoursRequired =
    computed(() => {

      const available =
        this.targetAvailableMinutes();

      if (available === null) {
        return 0;
      }

      return this.roundHours(
        Math.max(
          0,
          this.totalEstimatedMinutes() -
          available
        ) / 60
      );
    });


  readonly requiredDailyHoursForTarget =
    computed(() => {

      const target =
        this.selectedTargetWeeks();

      if (
        target === null ||
        target <= 0 ||
        !this.hasLearningEstimate()
      ) {
        return null;
      }

      const availableDays =
        target *
        this.selectedStudyDaysPerWeek();

      const requiredHours =
        this.totalEstimatedMinutes() /
        availableDays /
        60;

      // Round upward to the nearest half hour.

      return Math.ceil(
        requiredHours * 2
      ) / 2;
    });


  // ============================================
  // CURRENT BACKEND PERSISTENCE LIMIT
  // ============================================

  readonly persistenceCompatible =
    computed(() => {

      const weeks =
        this.effectiveDurationWeeks();

      return (
        weeks >= 1 &&
        weeks <= 52
      );
    });


  // ============================================
  // SCHEDULE RECOMMENDATION
  // ============================================

  readonly scheduleRecommendation =
    computed(() => {

      if (!this.hasLearningEstimate()) {

        return (
          'Learning time estimates are unavailable. ' +
          'Please regenerate the curriculum.'
        );
      }

      if (this.scheduleConflict()) {

        return (
          `Your selected target does not provide ` +
          `enough learning time. You need approximately ` +
          `${this.additionalHoursRequired()} additional hours. ` +
          `Increase your study time or extend your target duration. ` +
          `Your curriculum will remain unchanged.`
        );
      }

      if (!this.persistenceCompatible()) {

        return (
          `Your selected learning schedule requires ` +
          `${this.effectiveDurationWeeks()} weeks. ` +
          `The current course storage supports up to ` +
          `52 weeks. Your curriculum will not be shortened.`
        );
      }

      return (
        `At ${this.selectedHoursPerDay()} hours per day, ` +
        `${this.selectedStudyDaysPerWeek()} days per week, ` +
        `you can complete this learning path in approximately ` +
        `${this.recommendedDurationWeeks()} weeks. ` +
        `Your actual completion time may vary based on ` +
        `your progress and understanding.`
      );
    });


  // ============================================
  // GENERATION VALIDATION
  // ============================================

  get canGenerate(): boolean {

    return (
      !this.generating() &&
      !this.saving() &&
      this.details.goal.trim().length > 0 &&
      this.details.topic.trim().length > 0 &&
      this.details.level !== null
    );
  }


  readonly canConfirmCourse = computed(() => {

    return (
      this.draft() !== null &&
      this.hasLearningEstimate() &&
      this.scheduleConfirmed() &&
      !this.scheduleConflict() &&
      this.persistenceCompatible() &&
      !this.generating() &&
      !this.saving()
    );
  });


  // ============================================
  // INITIALIZATION
  // ============================================

  ngOnInit(): void {

    const plan =
      this.planHandoff.consumePlan();

    if (!plan) {
      return;
    }

    this.applyLearningPlan(plan);
  }


  // ============================================
  // ASK ISH LEARNING PLAN HANDOFF
  // ============================================

  private applyLearningPlan(
    plan: IshLearningPlanIntent
  ): void {

    const legacyTopics = [
      ...(plan.frontend ?? []),
      ...(plan.backend ?? []),
      ...(plan.databases ?? [])
    ];

    const preferredTopics = [
      ...(plan.preferredTopics ?? []),
      ...legacyTopics
    ];

    const existingKnowledge = [
      ...(plan.existingKnowledge ?? []),
      ...(plan.existingSkills ?? [])
    ];

    this.learningPreferences = {

      learningObjective:
        plan.learningObjective ??
        plan.careerGoal ??
        null,

      preferredTopics: [
        ...new Set(preferredTopics)
      ],

      existingKnowledge: [
        ...new Set(existingKnowledge)
      ],

      excludedTopics: [
        ...(plan.excludedTopics ?? [])
      ],

      preferences: {
        ...(plan.preferences ?? {})
      }
    };

    this.details = {

      goal: plan.goal,

      topic: plan.topic?.trim() || '',

      level: plan.level ?? null,

      durationWeeks:
        plan.durationWeeks ?? null,

      hoursPerDay:
        plan.hoursPerDay ?? null
    };

    this.initializeScheduleFromDetails();

    this.messages.update(items => [
      ...items,
      {
        role: 'assistant',

        content:
          'I brought your learning requirements from Ish. ' +
          'Review your subject, learning objective, ' +
          'experience level and existing knowledge. ' +
          'I will estimate the required learning hours ' +
          'before you finalize your study schedule.'
      }
    ]);
  }


  // ============================================
  // CHAT INTERACTION
  // ============================================

  sendMessage(): void {

    const message =
      this.messageInput.trim();

    if (
      !message ||
      this.saving() ||
      this.generating()
    ) {
      return;
    }

    this.invalidatePreview();

    this.messages.update(items => [
      ...items,
      {
        role: 'user',
        content: message
      }
    ]);

    const parsed =
      this.builderService.parseGoal(message);

    this.details = {

      goal: this.details.goal
        ? `${this.details.goal}\n${message}`
        : message,

      topic:
        parsed.topic ||
        this.details.topic,

      level:
        parsed.level ??
        this.details.level,

      durationWeeks:
        parsed.durationWeeks ??
        this.details.durationWeeks,

      hoursPerDay:
        parsed.hoursPerDay ??
        this.details.hoursPerDay
    };

    this.initializeScheduleFromDetails();

    this.messageInput = '';

    const missing: string[] = [];

    if (!this.details.topic.trim()) {

      missing.push(
        'the subject you want to learn'
      );
    }

    if (!this.details.level) {

      missing.push(
        'your current experience level'
      );
    }

    const response = missing.length

      ? `Thanks! Please tell me ${missing.join(', ')}. ` +
        'You can also edit your learning requirements.'

      : `I have enough information to prepare your ` +
        `${this.details.topic} curriculum. ` +
        'I will estimate the required learning hours, ' +
        'including teaching, practice, projects, ' +
        'revision and assessments. You can then ' +
        'choose a study schedule that works for you.';

    this.messages.update(items => [
      ...items,
      {
        role: 'assistant',
        content: response
      }
    ]);
  }


  // ============================================
  // LEARNING REQUIREMENT SETTERS
  // ============================================

  setGoal(value: string): void {

    this.details.goal = value;

    this.invalidatePreview();
  }


  setTopic(value: string): void {

    this.details.topic = value;

    this.invalidatePreview();
  }


  setLevel(value: string): void {

    if (
      value === 'beginner' ||
      value === 'intermediate' ||
      value === 'advanced'
    ) {

      this.details.level =
        value as CourseLevel;

    } else {

      this.details.level = null;
    }

    this.invalidatePreview();
  }


  // ============================================
  // LEARNING PREFERENCE SETTERS
  // ============================================

  get existingKnowledgeText(): string {

    return this.learningPreferences
      .existingKnowledge.join(', ');
  }


  get preferredTopicsText(): string {

    return this.learningPreferences
      .preferredTopics.join(', ');
  }


  get excludedTopicsText(): string {

    return this.learningPreferences
      .excludedTopics.join(', ');
  }


  setLearningObjective(value: string): void {

    this.learningPreferences.learningObjective =
      value.trim() || null;

    this.invalidatePreview();
  }


  setExistingKnowledge(value: string): void {

    this.learningPreferences.existingKnowledge =
      this.parseList(value);

    this.invalidatePreview();
  }


  setPreferredTopics(value: string): void {

    this.learningPreferences.preferredTopics =
      this.parseList(value);

    this.invalidatePreview();
  }


  setExcludedTopics(value: string): void {

    this.learningPreferences.excludedTopics =
      this.parseList(value);

    this.invalidatePreview();
  }


  // ============================================
  // GENERATE CURRICULUM
  // ============================================

  async generatePreview(): Promise<void> {

    this.error.set('');

    if (!this.canGenerate) {

      this.error.set(
        'Please complete your learning goal, ' +
        'subject and experience level.'
      );

      return;
    }

    this.initializeScheduleFromDetails();

    const request: GenerateLearningPathRequest = {

      goal: this.details.goal.trim(),

      topic: this.details.topic.trim(),

      level: this.details.level!,

      // Curriculum scope must not be restricted
      // by a target completion duration.

      durationWeeks: null,

      // Provisional calculation assumptions.
      // The student finalizes these after generation.

      hoursPerDay:
        this.selectedHoursPerDay(),

      learningObjective:
        this.learningPreferences.learningObjective,

      existingKnowledge: [
        ...this.learningPreferences.existingKnowledge
      ],

      preferredTopics: [
        ...this.learningPreferences.preferredTopics
      ],

      excludedTopics: [
        ...this.learningPreferences.excludedTopics
      ],

      preferences: {

        ...this.learningPreferences.preferences,

        studyDaysPerWeek:
          String(
            this.selectedStudyDaysPerWeek()
          )
      }
    };

    const currentGeneration =
      ++this.generationId;

    this.generating.set(true);

    this.draft.set(null);

    this.scheduleConfirmed.set(false);

    this.showConfirmModal.set(false);

    try {

      const generated = await firstValueFrom(
        this.learningPathApi.generateCourse(
          request
        )
      );

      if (
        currentGeneration !==
        this.generationId
      ) {
        return;
      }

      if (
        !Array.isArray(generated.modules) ||
        generated.modules.length === 0 ||
        generated.modules.some(
          module =>
            !Array.isArray(module.lessons) ||
            module.lessons.length === 0
        )
      ) {

        throw new Error(
          'The AI returned an incomplete curriculum.'
        );
      }

      this.draft.set(generated);

      if (!this.hasLearningEstimate()) {

        this.error.set(
          'Your curriculum was generated, but ' +
          'learning time estimates are unavailable. ' +
          'Please regenerate the curriculum.'
        );

        return;
      }

      this.messages.update(items => [
        ...items,
        {
          role: 'assistant',

          content:
            `I've prepared your ${generated.topic} ` +
            `learning path with ${this.totalModules()} modules ` +
            `and ${this.totalLessons()} lessons. ` +
            `The estimated learning effort is ` +
            `${this.totalEstimatedHours()} hours. ` +
            `Review the curriculum and choose your ` +
            `preferred study schedule.`
        }
      ]);

    } catch (error) {

      if (
        currentGeneration !==
        this.generationId
      ) {
        return;
      }

      console.error(
        '[CourseBuilder] AI generation failed:',
        error
      );

      this.error.set(
        'Unable to generate your learning path. ' +
        'Please check that Spring Boot and your ' +
        'configured AI provider are running.'
      );

    } finally {

      if (
        currentGeneration ===
        this.generationId
      ) {

        this.generating.set(false);
      }
    }
  }


  // ============================================
  // PERSONALIZED SCHEDULE SETTERS
  // ============================================

  setDailyStudyHours(
    value: number | string
  ): void {

    if (this.saving() || this.generating()) {
      return;
    }

    const hours = Number(value);

    if (
      !Number.isFinite(hours) ||
      hours < 0.5 ||
      hours > 12
    ) {
      return;
    }

    this.selectedHoursPerDay.set(hours);

    this.details.hoursPerDay = hours;

    this.invalidateScheduleConfirmation();
  }


  setStudyDaysPerWeek(
    value: number | string
  ): void {

    if (this.saving() || this.generating()) {
      return;
    }

    const days = Number(value);

    if (
      !Number.isInteger(days) ||
      days < 1 ||
      days > 7
    ) {
      return;
    }

    this.selectedStudyDaysPerWeek.set(days);

    this.learningPreferences.preferences = {

      ...this.learningPreferences.preferences,

      studyDaysPerWeek: String(days)
    };

    this.invalidateScheduleConfirmation();
  }


  setTargetDuration(
    value: number | string | null
  ): void {

    if (this.saving() || this.generating()) {
      return;
    }

    if (
      value === null ||
      value === '' ||
      value === 'self-paced'
    ) {

      this.selectedTargetWeeks.set(null);

      this.details.durationWeeks = null;

      this.invalidateScheduleConfirmation();

      return;
    }

    const weeks = Number(value);

    if (
      !Number.isSafeInteger(weeks) ||
      weeks < 1
    ) {
      return;
    }

    this.selectedTargetWeeks.set(weeks);

    this.details.durationWeeks = weeks;

    this.invalidateScheduleConfirmation();
  }


  useRecommendedDuration(): void {

    if (this.saving() || this.generating()) {
      return;
    }

    this.selectedTargetWeeks.set(null);

    this.details.durationWeeks = null;

    this.invalidateScheduleConfirmation();
  }


  // ============================================
  // CONFIRM PERSONALIZED SCHEDULE
  // ============================================

  confirmSchedule(): void {

    this.error.set('');

    if (
      this.generating() ||
      this.saving()
    ) {
      return;
    }

    if (
      !this.draft() ||
      !this.hasLearningEstimate()
    ) {

      this.error.set(
        'Generate your curriculum before ' +
        'confirming your study schedule.'
      );

      return;
    }

    if (this.scheduleConflict()) {

      this.error.set(
        'Your selected target duration does not ' +
        'provide enough study time. Increase your ' +
        'daily study time or extend your duration.'
      );

      return;
    }

    if (!this.persistenceCompatible()) {

      this.error.set(
        'Your selected schedule exceeds the current ' +
        '52-week course storage limit.'
      );

      return;
    }

    this.scheduleConfirmed.set(true);
  }


  // ============================================
  // BUILD FINAL COURSE
  // ============================================

  private buildFinalCourseDraft():
    CourseDraft | null {

    const currentDraft = this.draft();

    if (
      !currentDraft ||
      !this.canConfirmCourse()
    ) {
      return null;
    }

    return {

      ...currentDraft,

      durationWeeks:
        this.effectiveDurationWeeks(),

      hoursPerDay:
        this.selectedHoursPerDay(),

      studyDaysPerWeek:
        this.selectedStudyDaysPerWeek(),

      requestedDurationWeeks:
        this.selectedTargetWeeks(),

      recommendedDurationWeeks:
        this.recommendedDurationWeeks(),

      requestedAvailableHours:
        this.targetAvailableHours(),

      totalLessons:
        this.totalLessons(),

      totalTeachingMinutes:
        this.totalTeachingMinutes(),

      totalPracticeMinutes:
        this.totalPracticeMinutes(),

      estimatedRevisionMinutes:
        this.totalRevisionMinutes(),

      estimatedAssessmentMinutes:
        this.totalAssessmentMinutes(),

      estimatedProjectMinutes:
        this.totalProjectMinutes(),

      totalEstimatedMinutes:
        this.totalEstimatedMinutes(),

      totalEstimatedHours:
        this.totalEstimatedHours(),

      scheduleConflict: false,

      persistenceCompatible: true,

      recommendation:
        this.scheduleRecommendation()
    };
  }


  // ============================================
  // SAVE COURSE
  // ============================================

  async confirmCourse(): Promise<void> {

    if (
      this.saving() ||
      this.generating()
    ) {
      return;
    }

    const finalDraft =
      this.buildFinalCourseDraft();

    if (!finalDraft) {

      this.error.set(
        'Please review and confirm your ' +
        'personalized study schedule.'
      );

      return;
    }

    this.error.set('');

    this.saving.set(true);

    try {

      const course = await firstValueFrom(
        this.courseService.createCourse(
          finalDraft
        )
      );

      await this.router.navigate([
        '/learning-path/course',
        course.id
      ]);

    } catch (error) {

      console.error(
        '[CourseBuilder] Unable to save course:',
        error
      );

      this.error.set(
        'Unable to save your learning path in Oracle. ' +
        'Please try again.'
      );

    } finally {

      this.saving.set(false);
    }
  }


  // ============================================
  // CONFIRMATION MODAL
  // ============================================

  openConfirmModal(): void {

    if (!this.canConfirmCourse()) {

      this.error.set(
        'Please confirm your study schedule first.'
      );

      return;
    }

    this.error.set('');

    this.showConfirmModal.set(true);
  }


  closeConfirmModal(): void {

    if (this.saving()) {
      return;
    }

    this.showConfirmModal.set(false);
  }


  confirmAndSaveCourse(): void {

    if (!this.canConfirmCourse()) {
      return;
    }

    this.showConfirmModal.set(false);

    void this.confirmCourse();
  }


  // ============================================
  // EDIT COURSE
  // ============================================

  editCourse(): void {

    if (this.saving()) {
      return;
    }

    this.invalidatePreview();
  }


  private invalidatePreview(): void {

    ++this.generationId;

    this.generating.set(false);

    this.draft.set(null);

    this.scheduleConfirmed.set(false);

    this.showConfirmModal.set(false);

    this.error.set('');
  }


  private invalidateScheduleConfirmation(): void {

    // Changing the schedule must not invalidate
    // or regenerate the curriculum.

    this.scheduleConfirmed.set(false);

    this.showConfirmModal.set(false);

    this.error.set('');
  }


  // ============================================
  // INITIALIZE SCHEDULE
  // ============================================

  private initializeScheduleFromDetails(): void {

    const hours =
      this.details.hoursPerDay;

    if (
      hours !== null &&
      Number.isFinite(hours) &&
      hours >= 0.5 &&
      hours <= 12
    ) {

      this.selectedHoursPerDay.set(hours);
    }

    const weeks =
      this.details.durationWeeks;

    if (
      weeks !== null &&
      Number.isSafeInteger(weeks) &&
      weeks >= 1
    ) {

      this.selectedTargetWeeks.set(weeks);

    } else {

      this.selectedTargetWeeks.set(null);
    }

    const preferredDays = Number(
      this.learningPreferences.preferences[
        'studyDaysPerWeek'
      ]
    );

    if (
      Number.isInteger(preferredDays) &&
      preferredDays >= 1 &&
      preferredDays <= 7
    ) {

      this.selectedStudyDaysPerWeek.set(
        preferredDays
      );
    }
  }


  // ============================================
  // FORMATTING HELPERS
  // ============================================

  formatLearningMinutes(
    value: number | null | undefined
  ): string {

    const minutes =
      Math.round(this.safeMinutes(value));

    if (minutes === 0) {
      return '0 min';
    }

    const hours =
      Math.floor(minutes / 60);

    const remainingMinutes =
      minutes % 60;

    if (hours === 0) {

      return `${remainingMinutes} min`;
    }

    if (remainingMinutes === 0) {

      return `${hours} hr`;
    }

    return `${hours} hr ${remainingMinutes} min`;
  }


  private isValidMinutes(
    value: number | null | undefined
  ): boolean {

    return (
      typeof value === 'number' &&
      Number.isFinite(value) &&
      value >= 0
    );
  }


  private safeMinutes(
    value: number | null | undefined
  ): number {

    return this.isValidMinutes(value)
      ? value!
      : 0;
  }


  private roundHours(
    value: number
  ): number {

    return Number(
      value.toFixed(2)
    );
  }


  private parseList(
    value: string
  ): string[] {

    return [
      ...new Set(
        value
          .split(/[,\n]+/)
          .map(item => item.trim())
          .filter(Boolean)
      )
    ];
  }
}