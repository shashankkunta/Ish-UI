
import {
  Component,
  computed,
  inject,
  OnInit,
  signal
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { ActivatedRoute, Router } from '@angular/router';
import { BackendExamService } from '../../../core/services/backend-exam-service';
import { CreateBackendExamRequest } from '../../../core/models/backend-exam';
import { BackButton } from '../../../shared/components/back-button/back-button';
import {
  ExamService,
  ExamLearningSubject,
  ExamSubjectSelection,
  ExamLearningChapter,
  ExamLearningLesson
} from '../../../core/services/exam';

type AssessmentMode = 'PRACTICE' | 'EXAM';

type Difficulty =
  | 'EASY'
  | 'MEDIUM'
  | 'HARD'
  | 'MIXED';

@Component({
  selector: 'app-exam-selection',
  standalone: true,
  imports: [RouterLink, MatIconModule, BackButton],
  templateUrl: './exam-selection.html',
  styleUrl: './exam-selection.scss'
})
export class ExamSelection implements OnInit {

  // =========================
  // DEPENDENCIES
  // =========================

  private readonly examService = inject(ExamService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly backendExamService = inject(BackendExamService);
  readonly subjects = signal<ExamLearningSubject[]>([]);

readonly focusTopic = signal<string | null>(null);


  readonly selection =
    signal<ExamSubjectSelection | null>(null);

  readonly loadingSubjects = signal(false);
  readonly loadingChapters = signal(false);
  readonly error = signal('');

  readonly generatingExam = signal(false);
  readonly generationMessage = signal('');

  // =========================
  // ASSESSMENT SELECTION
  // =========================

  readonly selectedLessonIds = signal<number[]>([]);
  readonly allowUnfinished = signal(false);

  readonly mode = signal<AssessmentMode>('PRACTICE');
  readonly difficulty = signal<Difficulty>('MIXED');
  readonly questionCount = signal(10);

  private requestVersion = 0;

  // =========================
  // COMPUTED VALUES
  // =========================

  readonly selectedSubject = computed(
    () => this.selection()?.subject ?? null
  );

  readonly chapters = computed<ExamLearningChapter[]>(
    () => this.selection()?.chapters ?? []
  );

  readonly selectedLessons = computed<ExamLearningLesson[]>(
    () => {
      const ids = new Set(this.selectedLessonIds());

      return this.chapters()
        .flatMap(chapter => chapter.lessons)
        .filter(lesson => ids.has(lesson.id));
    }
  );

  readonly selectedChapterCount = computed(() => {
    const ids = new Set(this.selectedLessonIds());

    return this.chapters().filter(
      chapter =>
        chapter.lessons.some(
          lesson => ids.has(lesson.id)
        )
    ).length;
  });

  readonly eligibleLessons = computed<ExamLearningLesson[]>(
    () => this.chapters()
      .flatMap(chapter => chapter.lessons)
      .filter(lesson => this.isEligible(lesson))
  );

  readonly allEligibleSelected = computed(() => {
    const eligible = this.eligibleLessons();
    const ids = new Set(this.selectedLessonIds());

    return (
      eligible.length > 0 &&
      eligible.every(lesson => ids.has(lesson.id))
    );
  });

  readonly canContinue = computed(() => {
    return (
      this.selectedSubject() !== null &&
      this.selectedLessonIds().length > 0 &&
      !this.loadingChapters() &&
      !this.generatingExam()
    );
  });

  // =========================
  // INITIALIZATION
  // =========================

  async ngOnInit(): Promise<void> {
    await this.loadSubjects();

    const params = this.route.snapshot.queryParamMap;

const requestedTopic = params.get('topic');

if (
  requestedTopic &&
  requestedTopic.trim().length > 0 &&
  requestedTopic.trim().length <= 255
) {
  this.focusTopic.set(requestedTopic.trim());
}


    // Apply assessment mode from adaptive practice.
    const requestedMode = params.get('mode');

    if (
      requestedMode === 'PRACTICE' ||
      requestedMode === 'EXAM'
    ) {
      this.mode.set(requestedMode);
    }

    // Apply recommended difficulty.
    const requestedDifficulty = params.get('difficulty');

    if (
      requestedDifficulty === 'EASY' ||
      requestedDifficulty === 'MEDIUM' ||
      requestedDifficulty === 'HARD' ||
      requestedDifficulty === 'MIXED'
    ) {
      this.difficulty.set(requestedDifficulty);
    }

    // Apply requested question count.
    const requestedCountParam = params.get('questionCount');

    if (requestedCountParam !== null) {
      const requestedCount = Number(requestedCountParam);
      this.setQuestionCount(requestedCount);
    }

    // Read the subject ID.
    const subjectIdParam = params.get('subjectId');

    if (subjectIdParam === null) {
      return;
    }

    const subjectId = Number(subjectIdParam);

    if (
      !Number.isSafeInteger(subjectId) ||
      subjectId <= 0
    ) {
      this.error.set('Invalid subject ID in the practice link.');
      return;
    }

    const subjectExists = this.subjects().some(
      subject => subject.id === subjectId
    );

    if (!subjectExists) {
      if (!this.error()) {
        this.error.set('The requested subject was not found.');
      }
      return;
    }

    // Load the selected subject and its lessons.
    await this.chooseSubject(subjectId);

    // Ensure the correct subject finished loading.
    if (this.selectedSubject()?.id !== subjectId) {
      return;
    }

    // Read the weak lesson ID.
    const lessonIdParam = params.get('lessonId');

    if (lessonIdParam === null) {
      return;
    }

    const lessonId = Number(lessonIdParam);

    if (
      !Number.isSafeInteger(lessonId) ||
      lessonId <= 0
    ) {
      this.error.set('Invalid lesson ID in the practice link.');
      return;
    }

    // Find the exact lesson within the selected subject.
    const lesson = this.chapters()
      .flatMap(chapter => chapter.lessons)
      .find(item => item.id === lessonId);

    if (!lesson) {
      this.error.set(
        'The recommended lesson was not found in this subject. Please select a lesson manually.'
      );
      return;
    }

    // Allow unfinished lessons when needed.
    if (!lesson.completed) {
      this.allowUnfinished.set(true);
    }

    // Focus the assessment on the weak lesson.
    this.selectedLessonIds.set([lesson.id]);
  }

  // =========================
  // LOAD SUBJECTS FROM ORACLE
  // =========================

  async loadSubjects(): Promise<void> {
    if (this.generatingExam()) {
      return;
    }

    this.loadingSubjects.set(true);
    this.error.set('');

    try {
      const result =
        await this.examService.getLearningSubjects();

      // Show subjects with the highest learning progress first.
      // Keep 0% subjects visible at the bottom.
      const sortedSubjects = [...result].sort(
        (a, b) => b.progressPercent - a.progressPercent
      );

      this.subjects.set(sortedSubjects);

    } catch (error) {
      console.error(
        'Unable to load exam subjects:',
        error
      );

      this.error.set(
        'Could not load subjects. Please check your connection.'
      );

    } finally {
      this.loadingSubjects.set(false);
    }
  }

  // =========================
  // LOAD CHAPTERS AND LESSONS
  // =========================

  async chooseSubject(
    subjectId: number
  ): Promise<void> {

    if (
      !Number.isSafeInteger(subjectId) ||
      subjectId <= 0
    ) {
      this.error.set('Invalid subject selected.');
      return;
    }

    const version = ++this.requestVersion;
    this.focusTopic.set(null);

    this.loadingChapters.set(true);
    this.error.set('');

    this.selection.set(null);
    this.selectedLessonIds.set([]);
    this.allowUnfinished.set(false);

    try {
      const result =
        await this.examService.getSubjectSelection(
          subjectId
        );

      // Ignore outdated responses.
      if (version !== this.requestVersion) {
        return;
      }

      this.selection.set(result);

      // Select completed lessons by default.
      const completedLessonIds = result.chapters
        .flatMap(chapter => chapter.lessons)
        .filter(lesson => lesson.completed)
        .map(lesson => lesson.id);

      this.selectedLessonIds.set(completedLessonIds);

    } catch (error) {
      if (version !== this.requestVersion) {
        return;
      }

      console.error(
        'Unable to load exam chapters:',
        error
      );

      this.error.set(
        'Could not load chapters and lessons for this subject.'
      );

    } finally {
      if (version === this.requestVersion) {
        this.loadingChapters.set(false);
      }
    }
  }

  // =========================
  // BACK TO SUBJECTS
  // =========================

  backToSubjects(): void {
    if (this.generatingExam()) {
      return;
    }

    ++this.requestVersion;

    this.selection.set(null);
    this.selectedLessonIds.set([]);
    this.allowUnfinished.set(false);

    this.loadingChapters.set(false);
    this.error.set('');
  }

  // =========================
  // LESSON ELIGIBILITY
  // =========================

  isEligible(
    lesson: ExamLearningLesson
  ): boolean {
    return (
      lesson.completed ||
      this.allowUnfinished()
    );
  }

  // =========================
  // SELECT / DESELECT LESSON
  // =========================

  toggleLesson(
    lesson: ExamLearningLesson
  ): void {
    if (this.generatingExam()) {
      return;
    }

    if (!this.isEligible(lesson)) {
      return;
    }

    this.selectedLessonIds.update(current => {
      if (current.includes(lesson.id)) {
        return current.filter(
          id => id !== lesson.id
        );
      }

      return [
        ...current,
        lesson.id
      ];
    });
  }

  isLessonSelected(
    lessonId: number
  ): boolean {
    return this.selectedLessonIds()
      .includes(lessonId);
  }

  // =========================
  // CHAPTER SELECTION
  // =========================

  selectedInChapter(
    chapter: ExamLearningChapter
  ): number {
    const ids = new Set(this.selectedLessonIds());

    return chapter.lessons.filter(
      lesson => ids.has(lesson.id)
    ).length;
  }

  eligibleInChapter(
    chapter: ExamLearningChapter
  ): number {
    return chapter.lessons.filter(
      lesson => this.isEligible(lesson)
    ).length;
  }

  toggleChapter(
    chapter: ExamLearningChapter
  ): void {
    if (this.generatingExam()) {
      return;
    }

    const eligibleIds = chapter.lessons
      .filter(lesson => this.isEligible(lesson))
      .map(lesson => lesson.id);

    if (eligibleIds.length === 0) {
      return;
    }

    const current = new Set(
      this.selectedLessonIds()
    );

    const allSelected = eligibleIds.every(
      id => current.has(id)
    );

    for (const id of eligibleIds) {
      if (allSelected) {
        current.delete(id);
      } else {
        current.add(id);
      }
    }

    this.selectedLessonIds.set([...current]);
  }

  // =========================
  // SELECT ALL ELIGIBLE LESSONS
  // =========================

  selectAllEligible(): void {
    if (this.generatingExam()) {
      return;
    }

    if (this.allEligibleSelected()) {
      this.selectedLessonIds.set([]);
      return;
    }

    const eligibleIds = this.eligibleLessons()
      .map(lesson => lesson.id);

    this.selectedLessonIds.set(eligibleIds);
  }

  // =========================
  // INCLUDE UNFINISHED LESSONS
  // =========================

  setAllowUnfinished(
    value: boolean
  ): void {
    if (this.generatingExam()) {
      return;
    }

    this.allowUnfinished.set(value);

    if (!value) {
      const completedIds = new Set(
        this.chapters()
          .flatMap(chapter => chapter.lessons)
          .filter(lesson => lesson.completed)
          .map(lesson => lesson.id)
      );

      this.selectedLessonIds.update(
        current =>
          current.filter(
            id => completedIds.has(id)
          )
      );
    }
  }

  // =========================
  // ASSESSMENT SETTINGS
  // =========================

  setMode(
    value: AssessmentMode
  ): void {
    if (this.generatingExam()) {
      return;
    }

    this.mode.set(value);
  }

  setDifficulty(
    value: Difficulty
  ): void {
    if (this.generatingExam()) {
      return;
    }

    this.difficulty.set(value);
  }

  setQuestionCount(
    value: number
  ): void {
    if (this.generatingExam()) {
      return;
    }

    const allowedCounts = [
      5,
      10,
      20,
      30
    ];

    if (allowedCounts.includes(value)) {
      this.questionCount.set(value);
    }
  }

  // =========================
  // ASSESSMENT CONFIGURATION
  // =========================

  getAssessmentConfiguration() {
    const subject = this.selectedSubject();

    if (!subject) {
      throw new Error(
        'Please select a subject first.'
      );
    }

    const lessonIds = this.selectedLessonIds();

    if (lessonIds.length === 0) {
      throw new Error(
        'Please select at least one lesson.'
      );
    }

    
return {
  subjectId: subject.id,
  lessonIds: [...lessonIds],
  mode: this.mode(),
  difficulty: this.difficulty(),
  questionCount: this.questionCount(),

  // Only send the topic for practice assessments.
  ...(this.mode() === 'PRACTICE' && this.focusTopic()
    ? { focusTopic: this.focusTopic()! }
    : {})
};

  }

  // =========================
  // CREATE + GENERATE AI EXAM
  // =========================

  async createAiExam(): Promise<void> {
    if (
      !this.canContinue() ||
      this.generatingExam()
    ) {
      return;
    }

    this.generatingExam.set(true);
    this.error.set('');
    this.generationMessage.set(
      'Creating your exam...'
    );

    let createdAttemptId: number | null = null;

    try {
      const configuration: CreateBackendExamRequest =
        this.getAssessmentConfiguration();

      const created =
        await this.backendExamService.createExam(
          configuration
        );

      createdAttemptId = created.attemptId;

      if (created.status !== 'CREATING') {
        throw new Error(
          'Unexpected status when creating the exam.'
        );
      }

      this.generationMessage.set(
        'Generating questions with AI. This may take a moment...'
      );

      const generated =
        await this.backendExamService.generateQuestions(
          created.attemptId
        );

      if (
        generated.status !== 'READY' ||
        generated.generatedQuestions !==
          configuration.questionCount
      ) {
        throw new Error(
          'The generated exam is not ready.'
        );
      }

      this.generationMessage.set(
        'Exam ready! Opening your questions...'
      );

      const navigated = await this.router.navigate(
        [
          '/exams/backend',
          created.attemptId,
          'take'
        ]
      );

      if (!navigated) {
        throw new Error(
          'Exam created, but navigation was cancelled.'
        );
      }

    } catch (err: unknown) {
      console.error(
        'AI exam creation failed:',
        err
      );

      const message =
        err instanceof Error
          ? err.message
          : 'Unknown error';

      this.error.set(
        createdAttemptId == null
          ? `Could not create the exam. ${message}`
          : `Exam attempt ${createdAttemptId} was created, but the exam could not be opened. ${message}`
      );

    } finally {
      this.generatingExam.set(false);
      this.generationMessage.set('');
    }
  }
}
