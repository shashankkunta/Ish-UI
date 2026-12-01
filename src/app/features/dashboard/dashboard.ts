import {
  Component,
  computed,
  inject,
  OnInit,
  signal
} from '@angular/core';

import {
  MatIconModule
} from '@angular/material/icon';

import {
  RouterLink
} from '@angular/router';

import {
  HttpErrorResponse
} from '@angular/common/http';

import {
  firstValueFrom
} from 'rxjs';

import {
  Auth
} from '../../core/services/auth';

import {
  CustomLearningPathService
} from '../../core/services/custom-learning-path';

import {
  LessonService
} from '../../core/services/lesson';

import {
  CustomLearningPath,
  CourseLesson
} from '../../core/models/custom-learning-path';


@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    RouterLink,
    MatIconModule
  ],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss'
})
export class Dashboard implements OnInit {

  private readonly auth = inject(Auth);

  private readonly courseService =
    inject(CustomLearningPathService);

  private readonly lessonService =
    inject(LessonService);


  // =========================================
  // AUTHENTICATION STATE
  // =========================================

  readonly currentUser =
    this.auth.currentUser;

  readonly authStatus =
    this.auth.authStatus;

  readonly isLoggingOut =
    this.auth.isLoggingOut;


  // =========================================
  // PROFILE STATE
  // =========================================

  readonly profileLoading = signal(false);

  readonly profileError = signal('');


  // =========================================
  // COURSE STATE
  // =========================================

  readonly coursesLoading = signal(false);

  readonly coursesError = signal('');

  readonly courses =
    this.courseService.courses;

  readonly coursesLoaded = signal(false);
  readonly showLearningIntroduction = computed(() =>
    this.authStatus() === 'authenticated' && this.coursesLoaded() &&
    !this.coursesLoading() && !this.coursesError() && this.courses().length === 0
  );
  readonly pausedCourseCount = computed(() => this.courses().filter(c => c.status === 'paused').length);
  readonly completedCourseCount = computed(() => this.courses().filter(c => c.status === 'completed').length);
  readonly learningSteps = [
    { icon: 'flag', title: 'Set your learning goal', description: 'Choose a subject, skill or career you want to pursue.' },
    { icon: 'route', title: 'Build your learning path', description: 'Get a structured curriculum based on your goals, skill level and available time.' },
    { icon: 'school', title: 'Learn with Ish', description: 'Attend interactive AI lessons, ask questions and learn at your own pace.' },
    { icon: 'insights', title: 'Track your progress', description: 'Complete lessons, test your knowledge and adjust your learning schedule.' }
  ];
  readonly learningFeatures = [
    { icon: 'record_voice_over', title: 'Interactive AI Classroom', description: 'Learn through voice-based teaching, explanations and live captions.' },
    { icon: 'calendar_month', title: 'Flexible study schedule', description: 'Choose your study days, adjust your pace, pause and resume learning.' },
    { icon: 'local_library', title: 'Personal learning library', description: 'Access your lessons, notes and learning materials in one place.' },
    { icon: 'quiz', title: 'Test your knowledge', description: 'Practice what you learn and discover areas where you can improve.' }
  ];



  // =========================================
  // ACTIVE COURSES
  // =========================================

  readonly activeCourses = computed(() =>

    this.courses().filter(
      course => course.status === 'active'
    )

  );


  readonly activeCourseCount = computed(() =>

    this.activeCourses().length

  );


  // =========================================
  // CLASSROOM PROGRESS
  // =========================================

  readonly completedLessons = computed(() => {

    // Reading the progress signal ensures
    // dashboard statistics update reactively.

    this.lessonService.progressRecords();

    return this.activeCourses().reduce(

      (total, course) =>
        total + this.getCourseCompletedLessons(course),

      0

    );

  });


  readonly totalLessons = computed(() =>

    this.activeCourses().reduce(

      (total, course) =>
        total + this.getCourseTotalLessons(course),

      0

    )

  );


  readonly overallProgress = computed(() => {

    const total = this.totalLessons();

    return total === 0
      ? 0
      : Math.round(
          this.completedLessons() / total * 100
        );

  });


  // =========================================
  // COMPONENT INITIALIZATION
  // =========================================

  async ngOnInit(): Promise<void> {

    await Promise.all([

      this.loadStudentProfile(),

      this.loadMyCourses()

    ]);

  }


  // =========================================
  // LOAD STUDENT PROFILE
  // =========================================

  async loadStudentProfile(): Promise<void> {

    if (
      this.profileLoading() ||
      this.isLoggingOut()
    ) {
      return;
    }

    this.profileLoading.set(true);

    this.profileError.set('');

    const generation =
      this.auth.getSessionGeneration();

    try {

      await firstValueFrom(
        this.auth.getProfile()
      );

    } catch (error: unknown) {

      // Ignore errors belonging to a session
      // that has already been replaced or expired.

      if (
        !this.auth.isCurrentSession(generation) ||
        this.isLoggingOut()
      ) {
        return;
      }

      this.handleProfileError(error);

    } finally {

      this.profileLoading.set(false);

    }

  }


  // =========================================
  // PROFILE ERROR HANDLING
  // =========================================

  private handleProfileError(
    error: unknown
  ): void {

    if (error instanceof HttpErrorResponse) {

      switch (error.status) {

        case 401:

          // Authentication recovery and session
          // expiration are handled centrally
          // by the authentication interceptor.

          if (this.authStatus() === 'unauthenticated') {
            return;
          }

          this.profileError.set(
            'Unable to verify your session. Please try again.'
          );

          return;


        case 403:

          // Forbidden does not necessarily
          // indicate an expired session.

          this.profileError.set(
            'You do not have permission to access this profile.'
          );

          return;


        case 0:

          this.profileError.set(
            'Cannot connect to the server. Please try again.'
          );

          return;


        case 429:

          this.profileError.set(
            'Too many requests. Please wait before trying again.'
          );

          return;


        case 500:
        case 502:
        case 503:
        case 504:

          this.profileError.set(
            'The profile service is temporarily unavailable. Please try again.'
          );

          return;

      }

    }

    this.profileError.set(
      'Unable to load your student profile.'
    );

  }


  // =========================================
  // LOAD LEARNING COURSES
  // =========================================

  async loadMyCourses(): Promise<void> {

    if (
      this.coursesLoading() ||
      this.isLoggingOut()
    ) {
      return;
    }

    this.coursesLoaded.set(false);
    this.coursesLoading.set(true);

    this.coursesError.set('');

    const generation =
      this.auth.getSessionGeneration();

    try {

      await Promise.all([

        firstValueFrom(
          this.courseService.loadMyCourses()
        ),

        this.lessonService.refreshProgress()

      ]);

      if (
        !this.auth.isCurrentSession(generation) ||
        this.isLoggingOut()
      ) {
        return;
      }

      this.coursesLoaded.set(true);

      console.log(
        '[Dashboard] Courses and classroom progress loaded:',
        this.courses().length
      );

    } catch (error: unknown) {

      if (
        !this.auth.isCurrentSession(generation) ||
        this.isLoggingOut()
      ) {
        return;
      }

      console.error(
        '[Dashboard] Failed to load courses:',
        error
      );

      this.handleCoursesError(error);

    } finally {

      this.coursesLoading.set(false);

    }

  }


  // =========================================
  // COURSE ERROR HANDLING
  // =========================================

  private handleCoursesError(
    error: unknown
  ): void {

    if (error instanceof HttpErrorResponse) {

      switch (error.status) {

        case 401:

          if (this.authStatus() === 'unauthenticated') {
            return;
          }

          this.coursesError.set(
            'Unable to verify your session. Please try again.'
          );

          return;


        case 403:

          this.coursesError.set(
            'You do not have permission to access these learning courses.'
          );

          return;


        case 0:

          this.coursesError.set(
            'Cannot connect to the server. Please try again.'
          );

          return;


        case 429:

          this.coursesError.set(
            'Too many requests. Please wait before trying again.'
          );

          return;


        case 500:
        case 502:
        case 503:
        case 504:

          this.coursesError.set(
            'The learning service is temporarily unavailable. Please try again.'
          );

          return;

      }

    }

    this.coursesError.set(
      'Unable to load your learning courses.'
    );

  }


  // =========================================
  // RETRY DASHBOARD LOADING
  // =========================================

  async retryDashboard(): Promise<void> {

    if (this.isLoggingOut()) {
      return;
    }

    await Promise.all([

      this.loadStudentProfile(),

      this.loadMyCourses()

    ]);

  }


  // =========================================
  // TOTAL COURSE LESSONS
  // =========================================

  getCourseTotalLessons(
    course: CustomLearningPath
  ): number {

    return course.modules.reduce(

      (total, module) =>
        total + module.lessons.length,

      0

    );

  }


  // =========================================
  // CHECK LESSON COMPLETION
  // =========================================

  isLessonCompleted(
    lesson: CourseLesson
  ): boolean {

    if (lesson.classroomLessonId == null) {
      return false;
    }

    return this.lessonService.getProgress(
      lesson.classroomLessonId
    )?.completed === true;

  }


  // =========================================
  // COMPLETED COURSE LESSONS
  // =========================================

  getCourseCompletedLessons(
    course: CustomLearningPath
  ): number {

    return course.modules.reduce(

      (total, module) =>

        total + module.lessons.filter(
          lesson => this.isLessonCompleted(lesson)
        ).length,

      0

    );

  }


  // =========================================
  // COURSE PROGRESS PERCENTAGE
  // =========================================

  getCourseProgress(
    course: CustomLearningPath
  ): number {

    const total =
      this.getCourseTotalLessons(course);

    if (total === 0) {
      return 0;
    }

    return Math.round(

      this.getCourseCompletedLessons(course) /
      total * 100

    );

  }


  // =========================================
  // FIRST INCOMPLETE LESSON
  // =========================================

  getFirstIncompleteLesson(
    course: CustomLearningPath
  ): string | null {

    for (const module of course.modules) {

      const lesson = module.lessons.find(

        item => !this.isLessonCompleted(item)

      );

      if (lesson) {
        return lesson.title;
      }

    }

    return null;

  }

}