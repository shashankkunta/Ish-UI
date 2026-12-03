import {
  Component,
  ElementRef,
  effect,
  viewChild,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { BackButton } from '../../../shared/components/back-button/back-button';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatIconModule } from '@angular/material/icon';
import { DecimalPipe } from '@angular/common';
import { MatTooltipModule } from '@angular/material/tooltip';
import { firstValueFrom } from 'rxjs';

import { LessonService } from '../../../core/services/lesson';

import { CustomLearningPathService } from '../../../core/services/custom-learning-path';

import { LearningPathService } from '../../../core/services/learning-path';

import {
  ArchivedItem,
  CurriculumPreview,
  CurriculumOperation,
  CourseDependencyStatus,
  CourseLesson,
  CourseModule,
  CourseRevision,
  ScheduleUpdateRequest,
} from '../../../core/models/custom-learning-path';

type LessonStatus = 'not-started' | 'in-progress' | 'completed';

interface LessonProgressDisplay {
  stepIndex: number;
  totalSteps: number | null;
  percentage: number | null;
}

@Component({
  selector: 'app-course-detail',
  standalone: true,
  imports: [DecimalPipe, RouterLink, MatIconModule, MatTooltipModule, FormsModule, BackButton],
  templateUrl: './course-detail.html',
  styleUrl: './course-detail.scss',
})
export class CourseDetail implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly courseService = inject(CustomLearningPathService);

  private readonly learningPathService = inject(LearningPathService);

  private readonly lessonService = inject(LessonService);

  private readonly courseId = this.route.snapshot.paramMap.get('id') ?? '';

  readonly course = computed(() =>
    this.courseService.courses().find((item) => item.id === this.courseId),
  );

  readonly progress = computed(() => {
    const currentCourse = this.course();

    return currentCourse ? this.courseService.getProgress(currentCourse) : 0;
  });

  readonly starting = signal(false);

  readonly startingLessonId = signal<string | null>(null);

  readonly loading = signal(true);

  readonly error = signal('');

  // Reading this signal makes status calculations reactive
  // when classroom progress changes.
  readonly classroomProgress = computed(() => this.lessonService.progressRecords());

  async ngOnInit(): Promise<void> {
    if (!this.courseId) {
      this.loading.set(false);
      return;
    }

    try {
      await Promise.all([
        firstValueFrom(this.courseService.loadCourse(this.courseId)),
        this.lessonService.refreshProgress(),
        this.lessonService.initializeLessons(),
      ]);
    } catch (error) {
      console.error('[CourseDetail] Unable to load course progress:', error);

      this.error.set('Unable to load the latest course progress.');
    } finally {
      this.loading.set(false);
    }
  }

  private classroomLessonId(lesson: CourseLesson): number | null {
    const id = lesson.classroomLessonId;

    return id == null ? null : Number(id);
  }

  lessonStatus(lesson: CourseLesson): LessonStatus {
    if (lesson.completed) {
      return 'completed';
    }

    const classroomId = this.classroomLessonId(lesson);

    if (classroomId === null) {
      return 'not-started';
    }

    const saved = this.classroomProgress().find((item) => item.lessonId === classroomId);

    if (!saved) {
      return 'not-started';
    }

    return saved.completed ? 'completed' : 'in-progress';
  }

  lessonProgress(lesson: CourseLesson): LessonProgressDisplay | null {
    const classroomId = this.classroomLessonId(lesson);

    if (classroomId === null) {
      return null;
    }

    const saved = this.classroomProgress().find((item) => item.lessonId === classroomId);

    if (!saved) {
      return null;
    }

    const classroomLesson = this.lessonService.getLesson(classroomId);

    const totalSteps = classroomLesson?.steps.length ?? 0;

    if (totalSteps === 0) {
      return {
        stepIndex: saved.stepIndex,
        totalSteps: null,
        percentage: saved.completed ? 100 : null,
      };
    }

    const safeIndex = Math.max(0, Math.min(saved.stepIndex, totalSteps - 1));

    return {
      stepIndex: safeIndex,
      totalSteps,
      percentage: saved.completed ? 100 : Math.round((safeIndex / totalSteps) * 100),
    };
  }

  moduleProgress(module: CourseModule): number {
    if (module.lessons.length === 0) {
      return 0;
    }

    const completed = module.lessons.filter(
      (lesson) => this.lessonStatus(lesson) === 'completed',
    ).length;

    return Math.round((completed / module.lessons.length) * 100);
  }

  moduleCompletedCount(module: CourseModule): number {
    return module.lessons.filter((lesson) => this.lessonStatus(lesson) === 'completed').length;
  }

  moduleStatus(module: CourseModule): LessonStatus {
    if (module.lessons.length === 0) {
      return 'not-started';
    }

    const statuses = module.lessons.map((lesson) => this.lessonStatus(lesson));

    if (statuses.every((status) => status === 'completed')) {
      return 'completed';
    }

    if (statuses.some((status) => status !== 'not-started')) {
      return 'in-progress';
    }

    return 'not-started';
  }

  toggleLesson(moduleId: string, lessonId: string): void {
    this.courseService.toggleLesson(this.courseId, moduleId, lessonId);
  }

  async startLearning(): Promise<void> {
    const currentCourse = this.course();

    if (!currentCourse || this.starting() || this.curriculumBusy() || this.scheduleBusy()) {
      return;
    }

    const firstIncomplete = currentCourse.modules
      .flatMap((module) =>
        module.lessons.map((lesson) => ({
          module,
          lesson,
        })),
      )
      .find((item) => this.lessonStatus(item.lesson) !== 'completed');

    if (!firstIncomplete) {
      this.error.set('All lessons are marked complete.');
      return;
    }

    await this.startLesson(firstIncomplete.module, firstIncomplete.lesson);
  }

  async startLesson(module: CourseModule, lesson: CourseLesson): Promise<void> {
    const currentCourse = this.course();

    if (!currentCourse || this.starting() || this.curriculumBusy() || this.scheduleBusy()) {
      return;
    }

    this.error.set('');
    this.starting.set(true);
    this.startingLessonId.set(lesson.id);

    try {
      const response = await firstValueFrom(
        this.learningPathService.prepareLesson({
          courseId: currentCourse.id,
          courseTopic: currentCourse.topic,
          courseGoal: currentCourse.goal,
          level: currentCourse.level,
          moduleId: module.id,
          moduleTitle: module.title,
          lessonId: lesson.id,
          lessonTitle: lesson.title,
        }),
      );

      await firstValueFrom(this.courseService.loadCourse(currentCourse.id));

      await this.router.navigate(['/classroom', response.lessonId]);
    } catch (error) {
      console.error('[CourseDetail] Unable to start lesson:', error);

      this.error.set('Unable to prepare this lesson. Please try again.');
    } finally {
      this.starting.set(false);
      this.startingLessonId.set(null);
    }
  }

  readonly scheduleExpanded = signal(false);
  readonly curriculumExpanded = signal(false);
  readonly editingSchedule = signal(false);
  readonly scheduleBusy = signal(false);
  readonly scheduleError = signal('');
  readonly scheduleNotice = signal('');
  readonly historyOpen = signal(false);
  readonly historyBusy = signal(false);
  readonly historyError = signal('');
  readonly revisions = signal<CourseRevision[]>([]);
  readonly weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  editTitle = '';
  editWeeks: number | null = null;
  editHours: number | null = null;
  editMask = 0;
  private editVersion = 0;
  readonly pauseConfirmation = signal(false);
  private readonly pauseDialog = viewChild<ElementRef<HTMLDialogElement>>('pauseDialog');

  constructor() {
    effect(() => {
      const dialog = this.pauseDialog()?.nativeElement;
      const open = this.pauseConfirmation();
      if (!dialog) return;
      if (open && !dialog.open) dialog.showModal();
      else if (!open && dialog.open) dialog.close();
    });
  }

  openPauseConfirmation(): void {
    if (
      this.scheduleBusy() ||
      this.curriculumBusy() ||
      this.starting() ||
      this.loading() ||
      this.preview()
    )
      return;
    this.editingSchedule.set(false);
    this.scheduleError.set('');
    this.scheduleNotice.set('');
    this.pauseConfirmation.set(true);
  }

  cancelPauseDialog(event: Event): void {
    event.preventDefault();
    if (!this.scheduleBusy()) this.pauseConfirmation.set(false);
  }

  openSchedule(): void {
    const course = this.course();
    if (!course?.schedule || course.status === 'completed' || this.scheduleBusy()) return;
    this.editTitle = course.title;
    this.editWeeks = course.durationWeeks;
    this.editHours = course.hoursPerDay;
    this.editMask = course.schedule.studyDaysMask;
    this.editVersion = course.schedule.version;
    this.scheduleError.set('');
    this.scheduleNotice.set('');
    this.pauseConfirmation.set(false);
    this.editingSchedule.set(true);
  }
  selectedDays(mask: number): string {
    return this.weekdays.filter((_, i) => (mask & (1 << i)) !== 0).join(', ');
  }
  daySelected(i: number): boolean {
    return (this.editMask & (1 << i)) !== 0;
  }
  toggleDay(i: number): void {
    this.editMask ^= 1 << i;
  }
  get validSchedule(): boolean {
    return (
      this.editTitle.trim().length > 0 &&
      this.editTitle.trim().length <= 120 &&
      this.editWeeks !== null &&
      Number.isInteger(this.editWeeks) &&
      this.editWeeks >= 1 &&
      this.editWeeks <= 52 &&
      this.editHours !== null &&
      Number.isFinite(this.editHours) &&
      this.editHours >= 0.5 &&
      this.editHours <= 12 &&
      Math.abs(this.editHours * 100 - Math.round(this.editHours * 100)) < 0.000001 &&
      this.editMask > 0 &&
      this.editMask <= 127
    );
  }
  async saveSchedule(): Promise<void> {
    if (!this.validSchedule || this.scheduleBusy() || !this.editingSchedule()) return;
    const request: ScheduleUpdateRequest = {
      version: this.editVersion,
      title: this.editTitle.trim(),
      durationWeeks: this.editWeeks!,
      hoursPerDay: this.editHours!,
      studyDaysMask: this.editMask,
    };
    await this.runScheduleChange(() =>
      firstValueFrom(this.courseService.updateSchedule(this.courseId, request)),
    );
  }
  async confirmPauseChange(): Promise<void> {
    const course = this.course();
    if (!course?.schedule || course.status === 'completed' || !this.pauseConfirmation()) return;
    await this.runScheduleChange(() =>
      firstValueFrom(
        this.courseService.changePause(
          this.courseId,
          course.schedule!.version,
          course.status === 'active',
        ),
      ),
    );
  }
  private async runScheduleChange(operation: () => Promise<unknown>): Promise<void> {
    if (this.scheduleBusy() || this.curriculumBusy() || this.starting()) return;
    this.scheduleBusy.set(true);
    this.scheduleError.set('');
    this.scheduleNotice.set('');
    try {
      await operation();
      this.editingSchedule.set(false);
      this.pauseConfirmation.set(false);
      this.scheduleNotice.set('Learning schedule updated.');
      if (this.historyOpen()) await this.refreshHistory();
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 409) {
        this.editingSchedule.set(false);
        this.pauseConfirmation.set(false);
        this.scheduleError.set(
          'The course changed elsewhere. Reloading the latest schedule; reopen the editor to apply your changes.',
        );
        try {
          await firstValueFrom(this.courseService.loadCourse(this.courseId));
        } catch {
          this.scheduleError.set(
            'Unable to refresh the course. Reload this page before editing again.',
          );
        }
      } else {
        this.scheduleError.set('Unable to update the schedule. Please try again.');
      }
    } finally {
      this.scheduleBusy.set(false);
    }
  }
  async toggleHistory(): Promise<void> {
    this.historyOpen.update((value) => !value);
    if (this.historyOpen()) await this.refreshHistory();
  }
  async refreshHistory(): Promise<void> {
    if (this.historyBusy()) return;
    this.historyBusy.set(true);
    this.historyError.set('');
    try {
      this.revisions.set(await firstValueFrom(this.courseService.loadRevisions(this.courseId)));
    } catch {
      this.historyError.set('Unable to load revision history.');
    } finally {
      this.historyBusy.set(false);
    }
  }
  revisionTitle(type: string): string {
    const labels: Record<string, string> = {
      SCHEDULE_UPDATE: 'Learning schedule updated',
      DETAILS_UPDATE: 'Course details updated',
      PAUSE: 'Learning paused',
      RESUME: 'Learning resumed',
      CURRICULUM_UPDATE: 'Curriculum updated',
    };
    return labels[type] ?? 'Learning path updated';
  }
  revisionDate(value: string): string {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? 'Date unavailable'
      : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
          date,
        );
  }
  revisionChanges(revision: CourseRevision): { label: string; before: string; after: string }[] {
    const fields: Record<string, string> = {
      title: 'Course name',
      durationWeeks: 'Course duration',
      hoursPerDay: 'Daily study time',
      studyDaysMask: 'Study days',
      status: 'Status',
      startDate: 'Start date',
      targetEndDate: 'Target completion date',
      pausedAt: 'Paused at',
    };
    const format = (key: string, value: unknown): string => {
      if (value == null) return 'Not set';
      if (key === 'studyDaysMask' && typeof value === 'number') {
        return value === 127
          ? 'Every day'
          : value === 31
            ? 'Monday–Friday'
            : this.selectedDays(value);
      }
      if (key === 'durationWeeks') return `${value} weeks`;
      if (key === 'hoursPerDay') return `${value} hrs/day`;
      if (key === 'pausedAt') return this.revisionDate(String(value));
      if (key === 'startDate' || key === 'targetEndDate') {
        const date = new Date(`${value}T00:00:00Z`);
        return Number.isNaN(date.getTime())
          ? 'Date unavailable'
          : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(
              date,
            );
      }
      if (key === 'status') return String(value).replace(/^./, (c) => c.toUpperCase());
      return String(value);
    };
    try {
      const before = JSON.parse(revision.previousValues);
      const after = JSON.parse(revision.newValues);
      if (revision.changeType === 'CURRICULUM_UPDATE' && typeof after.archived === 'boolean')
        return [
          {
            label: String(after.title ?? 'Curriculum item'),
            before: before.archived ? 'Archived' : 'Active',
            after: after.archived ? 'Archived' : 'Active',
          },
        ];
      if (revision.changeType === 'CURRICULUM_UPDATE' && Array.isArray(after.modules)) {
        const changes: { label: string; before: string; after: string }[] = [];
        if (before.goal !== after.goal)
          changes.push({
            label: 'Learning goal',
            before: String(before.goal),
            after: String(after.goal),
          });
        const oldModules = Array.isArray(before.modules) ? before.modules : [];
        for (const m of after.modules) {
          const old = oldModules.find((x: { id: string }) => x.id === m.id);
          if (!old) changes.push({ label: m.title, before: 'Not included', after: 'Module added' });
          else
            for (const l of m.lessons ?? [])
              if (!(old.lessons ?? []).some((x: { id: string }) => x.id === l.id))
                changes.push({ label: l.title, before: 'Not included', after: 'Lesson added' });
        }
        return changes;
      }
      return Object.entries(fields)
        .filter(([key]) => before[key] !== after[key])
        .map(([key, label]) => ({
          label,
          before: format(key, before[key]),
          after: format(key, after[key]),
        }));
    } catch {
      return [];
    }
  }

  readonly curriculumBusy = signal(false);
  readonly curriculumError = signal('');
  readonly curriculumNotice = signal('');
  readonly curriculumMode = signal<'closed' | 'ai' | 'manual' | 'archive'>('closed');
  readonly archivedItems = signal<ArchivedItem[]>([]);
  readonly preview = signal<CurriculumPreview | null>(null);
  readonly pendingArchive = signal<{
    id: string;
    title: string;
    module: boolean;
    archive: boolean;
    version: number;
  } | null>(null);
  curriculumRequest = '';
  readonly curriculumLocked = signal(false);
  get curriculumDisabled(): boolean {
    return (
      this.curriculumBusy() ||
      this.scheduleBusy() ||
      this.starting() ||
      this.loading() ||
      this.curriculumLocked()
    );
  }
  async openCurriculum(mode: 'closed' | 'ai' | 'manual' | 'archive'): Promise<void> {
    if (this.curriculumDisabled || this.preview()) return;
    this.pendingArchive.set(null);
    this.curriculumError.set('');
    this.curriculumNotice.set('');
    this.editingSchedule.set(false);
    this.pauseConfirmation.set(false);
    this.curriculumMode.set(mode);
    this.pendingOrderRestore.set(null);
    if (mode === 'manual') await this.runCurriculum(() => this.refreshDependency());
    if (mode === 'archive' || mode === 'ai')
      await this.runCurriculum(async () => {
        this.archivedItems.set(await firstValueFrom(this.courseService.archived(this.courseId)));
      });
  }
  askArchive(id: string, title: string, module: boolean, archive: boolean): void {
    const version = this.course()?.schedule?.version;
    if (version == null || this.curriculumDisabled || this.preview() || this.pendingOrderRestore())
      return;
    this.pendingArchive.set({ id, title, module, archive, version });
  }
  async applyArchive(): Promise<void> {
    const item = this.pendingArchive();
    if (!item) return;
    await this.runCurriculum(async () => {
      await firstValueFrom(
        this.courseService.changeArchive(
          this.courseId,
          item.id,
          item.module,
          item.archive,
          item.version,
        ),
      );
      this.pendingArchive.set(null);
      await this.afterCurriculum(
        item.archive ? 'Content archived. You can restore it later.' : 'Content restored.',
      );
    });
  }
  async generateCurriculum(): Promise<void> {
    const version = this.course()?.schedule?.version;
    const request = this.curriculumRequest.trim();
    if (version == null || !request || request.length > 4000 || this.preview()) return;
    await this.runCurriculum(async () => {
      this.preview.set(
        await firstValueFrom(this.courseService.previewCurriculum(this.courseId, version, request)),
      );
    });
  }
  previewExpired(p: CurriculumPreview): boolean {
    return p.status !== 'PENDING' || Date.parse(p.expiresAt) <= Date.now();
  }
  async confirmPreview(): Promise<void> {
    const p = this.preview();
    if (
      !p ||
      !p.proposal.operations.length ||
      this.previewExpired(p) ||
      p.version !== this.course()?.schedule?.version
    )
      return;
    await this.runCurriculum(async () => {
      await firstValueFrom(this.courseService.confirmCurriculum(this.courseId, p.id));
      this.preview.set(null);
      this.curriculumRequest = '';
      await this.afterCurriculum('Curriculum updated.');
    });
  }
  async discardPreview(): Promise<void> {
    const p = this.preview();
    if (!p) return;
    await this.runCurriculum(async () => {
      if (!this.previewExpired(p))
        await firstValueFrom(this.courseService.discardCurriculum(this.courseId, p.id));
      this.preview.set(null);
    });
  }
  private async afterCurriculum(message: string): Promise<void> {
    this.curriculumNotice.set(message);
    this.dependency.set(null);
    if (this.curriculumMode() === 'manual') {
      try {
        await this.refreshDependency();
      } catch {
        this.dependency.set(null);
      }
    }
    const results = await Promise.allSettled([
      this.lessonService.refreshProgress(),
      firstValueFrom(this.courseService.archived(this.courseId)).then((items) =>
        this.archivedItems.set(items),
      ),
    ]);
    if (results.some((r) => r.status === 'rejected'))
      this.curriculumError.set(
        'Changes saved, but some information could not refresh. Reload the page.',
      );
    if (this.historyOpen()) await this.refreshHistory();
  }
  private async runCurriculum(work: () => Promise<void>): Promise<void> {
    if (this.curriculumDisabled) return;
    this.curriculumBusy.set(true);
    this.curriculumError.set('');
    this.curriculumNotice.set('');
    try {
      await work();
    } catch (e) {
      if (e instanceof HttpErrorResponse && [409, 410].includes(e.status)) {
        this.pendingArchive.set(null);
        this.preview.set(null);
        this.dependency.set(null);
        this.pendingOrderRestore.set(null);
        this.curriculumError.set(
          typeof e.error?.message === 'string'
            ? e.error.message
            : 'The change was rejected. Educational restrictions or a newer course version may prevent this movement.',
        );
        try {
          await firstValueFrom(this.courseService.loadCourse(this.courseId));
          this.archivedItems.set(await firstValueFrom(this.courseService.archived(this.courseId)));
        } catch {
          this.curriculumLocked.set(true);
          this.curriculumError.set('Reload this page before making further changes.');
        }
      } else
        this.curriculumError.set(
          'Unable to complete the request. Refresh before retrying if the connection was interrupted.',
        );
    } finally {
      this.curriculumBusy.set(false);
    }
  }
  readonly dependency = signal<CourseDependencyStatus | null>(null);
  readonly pendingOrderRestore = signal<{
    scope: 'ALL' | 'MODULES' | 'LESSONS';
    moduleId: number | null;
    version: number;
  } | null>(null);
  private async refreshDependency(): Promise<void> {
    this.dependency.set(null);
    this.dependency.set(await firstValueFrom(this.courseService.dependencyStatus(this.courseId)));
  }
  async reloadDependency(): Promise<void> {
    await this.runCurriculum(async () => {
      await firstValueFrom(this.courseService.loadCourse(this.courseId));
      await this.refreshDependency();
    });
  }
  async estimateStudyTime(): Promise<void> {
    const schedule = this.course()?.schedule;
    if (
      !schedule ||
      !schedule.unknownDurationLessons ||
      this.pendingArchive() ||
      this.pendingOrderRestore() ||
      this.preview() ||
      this.editingSchedule() ||
      this.pauseConfirmation()
    )
      return;
    await this.runCurriculum(async () => {
      await firstValueFrom(this.courseService.estimateDurations(this.courseId, schedule.version));
      await this.afterCurriculum('Missing study time estimates saved.');
    });
  }
  async evaluateOrder(): Promise<void> {
    const version = this.course()?.schedule?.version;
    if (version == null || this.pendingArchive() || this.pendingOrderRestore()) return;
    await this.runCurriculum(async () => {
      this.dependency.set(null);
      await firstValueFrom(this.courseService.evaluateDependencies(this.courseId, version));
      await firstValueFrom(this.courseService.loadCourse(this.courseId));
      await this.refreshDependency();
      this.curriculumNotice.set(
        'Learning sequence evaluated. Each movement is checked by the backend.',
      );
    });
  }
  movementReason(items: (CourseModule | CourseLesson)[], index: number, delta: number): string {
    const d = this.dependency();
    if (d?.status !== 'VERIFIED' || d.version !== this.course()?.schedule?.version)
      return 'Analyze or refresh the learning sequence first.';
    const item = items[index];
    const m = d.movements?.find(
      (x) => x.id === item?.id && (x.moduleId === null) === 'lessons' in item,
    );
    const direction = delta < 0 ? m?.up : m?.down;
    return direction?.advice ?? direction?.reason ?? 'Movement availability is unknown.';
  }
  canMove(items: (CourseModule | CourseLesson)[], index: number, delta: number): boolean {
    const d = this.dependency();
    const item = items[index];
    if (
      !item ||
      this.curriculumDisabled ||
      this.pendingArchive() ||
      this.pendingOrderRestore() ||
      d?.status !== 'VERIFIED' ||
      d.version !== this.course()?.schedule?.version
    )
      return false;
    const m = d.movements?.find(
      (x) => x.id === item.id && (x.moduleId === null) === 'lessons' in item,
    );
    return (delta < 0 ? m?.up : m?.down)?.allowed === true;
  }
  async moveItem(
    items: (CourseModule | CourseLesson)[],
    index: number,
    delta: number,
    moduleId: string | null = null,
  ): Promise<void> {
    if (!this.canMove(items, index, delta)) return;
    const m = this.dependency()?.movements?.find(
      (x) => x.id === items[index].id && x.moduleId === moduleId,
    );
    const advice = (delta < 0 ? m?.up : m?.down)?.advice;
    if (advice && !window.confirm(advice + '\n\nContinue with this change?')) return;
    const ids = items.map((i) => Number(i.id));
    const parent = moduleId === null ? null : Number(moduleId);
    if (
      ids.some((i) => !Number.isSafeInteger(i) || i <= 0) ||
      (parent !== null && (!Number.isSafeInteger(parent) || parent <= 0))
    ) {
      this.curriculumError.set('Unsupported curriculum ID.');
      return;
    }
    [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
    await this.runCurriculum(async () => {
      await firstValueFrom(
        this.courseService.moveOrder(this.courseId, this.course()!.schedule!.version, ids, parent),
      );
      await this.afterCurriculum('Learning order updated.');
    });
  }
  askOrderRestore(scope: 'ALL' | 'MODULES' | 'LESSONS', moduleId: string | null = null): void {
    const version = this.course()?.schedule?.version;
    const parent = moduleId === null ? null : Number(moduleId);
    if (
      version == null ||
      this.curriculumDisabled ||
      this.pendingArchive() ||
      (parent !== null && (!Number.isSafeInteger(parent) || parent <= 0))
    )
      return;
    this.pendingOrderRestore.set({ scope, moduleId: parent, version });
  }
  async applyOrderRestore(): Promise<void> {
    const r = this.pendingOrderRestore();
    if (!r) return;
    await this.runCurriculum(async () => {
      await firstValueFrom(
        this.courseService.restoreOrder(this.courseId, r.version, r.scope, r.moduleId),
      );
      this.pendingOrderRestore.set(null);
      await this.afterCurriculum(
        'Original sequence restored. Archive status and progress preserved.',
      );
    });
  }
  operationLabel(o: CurriculumOperation): string {
    const module = o.type.endsWith('MODULE');
    const items = this.course()?.modules ?? [];
    const title =
      o.module?.title ??
      o.lesson?.title ??
      (o.type === 'UPDATE_GOAL' ? o.goal : null) ??
      (module || o.type === 'ADD_LESSON'
        ? items.find((m) => m.id === o.itemId)?.title
        : items.flatMap((m) => m.lessons).find((l) => l.id === o.itemId)?.title) ??
      this.archivedItems().find((i) => i.id === o.itemId && (i.moduleId === null) === module)
        ?.title ??
      'Existing curriculum item';
    const labels: Record<string, string> = {
      ADD_MODULE: 'Add module',
      ADD_LESSON: 'Add lesson',
      ARCHIVE_MODULE: 'Archive module',
      ARCHIVE_LESSON: 'Archive lesson',
      RESTORE_MODULE: 'Restore module',
      RESTORE_LESSON: 'Restore lesson',
      UPDATE_GOAL: 'Update learning goal',
    };
    return `${labels[o.type] ?? 'Proposed change'}: ${title}`;
  }
}
