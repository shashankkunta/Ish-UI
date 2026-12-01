import { environment } from '../../../environments/environment';

import {
  Injectable,
  computed,
  inject,
  signal
} from '@angular/core';

import { HttpClient } from '@angular/common/http';
import {
  Observable,
  tap
} from 'rxjs';

import {
  LessonService
} from './lesson';

import {
  ArchivedItem, CurriculumPreview, CourseDependencyStatus,
  CourseDraft,
  CustomLearningPath,
  CourseRevision,
  ScheduleUpdateRequest
} from '../models/custom-learning-path';

interface CreateCourseRequest {
  goal: string;
  topic: string;
  level: string;
  durationWeeks: number;
  hoursPerDay: number;
  modules: {
    title: string;
    lessons: {
      title: string;
      description?: string | null;
      learningObjectives?: string[];
      prerequisites?: string[];
      requiredConcepts?: string[];
      estimatedTeachingMinutes?: number | null;
      estimatedPracticeMinutes?: number | null;
    }[];
  }[];
}

@Injectable({
  providedIn: 'root'
})
export class CustomLearningPathService {

  private readonly http = inject(HttpClient);

  private readonly lessonService =
    inject(LessonService);

  private readonly baseUrl =
    `${environment.apiUrl}/courses`;

  private readonly coursesState =
    signal<CustomLearningPath[]>([]);

  readonly courses =
    this.coursesState.asReadonly();

  readonly loading = signal(false);

  readonly error = signal('');

  readonly activeCourses = computed(() =>
    this.coursesState().filter(
      course => course.status === 'active'
    )
  );

  // =====================================
  // COURSE PROGRESS SUMMARY
  // =====================================

  readonly totalLessons = computed(() =>
    this.courses().reduce(
      (total, course) =>
        total + course.modules.reduce(
          (moduleTotal, module) =>
            moduleTotal + module.lessons.length,
          0
        ),
      0
    )
  );

  readonly completedLessons = computed(() =>
    this.courses().reduce(
      (total, course) =>
        total + course.modules.reduce(
          (moduleTotal, module) =>
            moduleTotal + module.lessons.filter(
              lesson => {
                if (lesson.completed) return true;
                if (lesson.classroomLessonId == null) {
                  return false;
                }

                return this.lessonService.getProgress(
                  lesson.classroomLessonId
                )?.completed === true;
              }
            ).length,
          0
        ),
      0
    )
  );

  readonly overallProgress = computed(() => {
    const total = this.totalLessons();

    if (total === 0) {
      return 0;
    }

    return Math.round(
      this.completedLessons() / total * 100
    );
  });

  // =====================================
  // GET COURSE
  // =====================================

  getCourse(
    id: string
  ): CustomLearningPath | undefined {
    return this.coursesState().find(
      course => course.id === id
    );
  }

  // =====================================
  // LOAD MY COURSES
  // =====================================

  loadMyCourses(): Observable<CustomLearningPath[]> {
    this.loading.set(true);
    this.error.set('');

    return this.http.get<CustomLearningPath[]>(
      `${this.baseUrl}/mine`
    ).pipe(
      tap({
        next: courses => {
          this.coursesState.set(courses);
          this.loading.set(false);
        },
        error: error => {
          console.error(
            '[CustomLearningPathService] Load failed:',
            error
          );

          this.error.set(
            'Unable to load your learning paths.'
          );

          this.loading.set(false);
        }
      })
    );
  }

  // =====================================
  // LOAD SINGLE COURSE
  // =====================================

  loadCourse(
    id: string
  ): Observable<CustomLearningPath> {
    return this.http.get<CustomLearningPath>(
      `${this.baseUrl}/${id}`
    ).pipe(
      tap(course => {
        this.coursesState.update(courses => {
          const existing = courses.findIndex(
            item => item.id === course.id
          );

          if (existing === -1) {
            return [course, ...courses];
          }

          return courses.map(item =>
            item.id === course.id
              ? course
              : item
          );
        });
      })
    );
  }

  // =====================================
  // CREATE COURSE
  // =====================================

  createCourse(
    draft: CourseDraft
  ): Observable<CustomLearningPath> {

    const request: CreateCourseRequest = {
      goal: draft.goal,
      topic: draft.topic,
      level: draft.level,
      durationWeeks: draft.durationWeeks,
      hoursPerDay: draft.hoursPerDay,
      modules: draft.modules.map(module => ({
        title: module.title,
        lessons: module.lessons.map(lesson => ({
          title: lesson.title,
          description: lesson.description,
          learningObjectives: lesson.learningObjectives,
          prerequisites: lesson.prerequisites,
          requiredConcepts: lesson.requiredConcepts,
          estimatedTeachingMinutes: lesson.estimatedTeachingMinutes,
          estimatedPracticeMinutes: lesson.estimatedPracticeMinutes
        }))
      }))
    };

    return this.http.post<CustomLearningPath>(
      this.baseUrl,
      request
    ).pipe(
      tap(course => {
        this.coursesState.update(courses => [
          course,
          ...courses.filter(
            item => item.id !== course.id
          )
        ]);
      })
    );
  }

  // =====================================
  // LESSON COMPLETION
  // =====================================

  toggleLesson(
    courseId: string,
    moduleId: string,
    lessonId: string
  ): void {
    console.warn(
      'Lesson completion is managed by LessonService.',
      { courseId, moduleId, lessonId }
    );
  }

  // =====================================
  // INDIVIDUAL COURSE PROGRESS
  // =====================================

  getProgress(
    course: CustomLearningPath
  ): number {

    const lessons = course.modules.flatMap(
      module => module.lessons
    );

    if (lessons.length === 0) {
      return 0;
    }

    const completedCount = lessons.filter(
      lesson => {
        if (lesson.completed) return true;
                if (lesson.classroomLessonId == null) {
          return false;
        }

        return this.lessonService.getProgress(
          lesson.classroomLessonId
        )?.completed === true;
      }
    ).length;

    return Math.round(
      completedCount / lessons.length * 100
    );
  }

  updateSchedule(id: string, request: ScheduleUpdateRequest): Observable<CustomLearningPath> {
    return this.http.patch<CustomLearningPath>(`${this.baseUrl}/${id}/schedule`, request)
      .pipe(tap(course => this.cacheCourse(course)));
  }

  changePause(id: string, version: number, pause: boolean): Observable<CustomLearningPath> {
    return this.http.post<CustomLearningPath>(`${this.baseUrl}/${id}/${pause ? 'pause' : 'resume'}`, { version })
      .pipe(tap(course => this.cacheCourse(course)));
  }

  loadRevisions(id: string): Observable<CourseRevision[]> {
    return this.http.get<CourseRevision[]>(`${this.baseUrl}/${id}/revisions`);
  }

  archived(id: string): Observable<ArchivedItem[]> {
    return this.http.get<ArchivedItem[]>(`${this.baseUrl}/${id}/curriculum/archived`);
  }
  changeArchive(id: string, item: string, module: boolean, archive: boolean, version: number): Observable<CustomLearningPath> {
    return this.http.post<CustomLearningPath>(`${this.baseUrl}/${id}/${module ? 'modules' : 'lessons'}/${item}/${archive ? 'archive' : 'restore'}`, {version}).pipe(tap(c => this.cacheCourse(c)));
  }
  previewCurriculum(id: string, version: number, requestText: string): Observable<CurriculumPreview> {
    return this.http.post<CurriculumPreview>(`${this.baseUrl}/${id}/curriculum/preview`, {version, requestText});
  }
  confirmCurriculum(id: string, previewId: string): Observable<CustomLearningPath> {
    return this.http.post<CustomLearningPath>(`${this.baseUrl}/${id}/curriculum/confirm`, {previewId}).pipe(tap(c => this.cacheCourse(c)));
  }
  discardCurriculum(id: string, previewId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}/curriculum/previews/${encodeURIComponent(previewId)}`);
  }

  dependencyStatus(id: string) {
    return this.http.get<CourseDependencyStatus>(`${this.baseUrl}/${id}/curriculum/dependencies`);
  }
  evaluateDependencies(id: string, version: number) {
    return this.http.post<CourseDependencyStatus>(`${this.baseUrl}/${id}/curriculum/dependencies/evaluate`, {version});
  }
  estimateDurations(id: string, version: number) {
    return this.http.post<CustomLearningPath>(`${this.baseUrl}/${id}/curriculum/durations/estimate`, {version}).pipe(tap(c => this.cacheCourse(c)));
  }
  moveOrder(id: string, version: number, orderedIds: number[], moduleId: number | null) {
    return this.http.post<CustomLearningPath>(`${this.baseUrl}/${id}/curriculum/order/${moduleId === null ? 'modules' : 'lessons'}`, {version, orderedIds, moduleId}).pipe(tap(c => this.cacheCourse(c)));
  }
  restoreOrder(id: string, version: number, scope: 'ALL' | 'MODULES' | 'LESSONS', moduleId: number | null) {
    return this.http.post<CustomLearningPath>(`${this.baseUrl}/${id}/curriculum/order/restore`, {version, scope, moduleId}).pipe(tap(c => this.cacheCourse(c)));
  }

  private cacheCourse(course: CustomLearningPath): void {
    this.coursesState.update(items => items.some(item => item.id === course.id)
      ? items.map(item => item.id === course.id ? course : item)
      : [course, ...items]);
  }
}
