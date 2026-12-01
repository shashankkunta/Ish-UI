
import {
  Component,
  OnInit,
  computed,
  inject,
  signal
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { Router } from '@angular/router';
import { BackButton } from '../../shared/components/back-button/back-button';
import {
  LearningPathService
} from '../../core/services/learning-path';

import {
  CustomCourseModuleResponse,
  CustomCourseLessonResponse
} from '../../core/services/course-api';

import {
  CourseApiService,
  CustomCourseResponse
} from '../../core/services/course-api';

import { StudentEnrollmentService }
  from '../../core/services/student-enrollment';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { ChapterNotes } from './components/chapter-notes/chapter-notes';
import { ChapterDoubts } from './components/chapter-doubts/chapter-doubts';
import { ChapterTimeline } from './components/chapter-timeline/chapter-timeline';

import { LessonService } from '../../core/services/lesson';
import { LessonApiService } from '../../core/services/lesson-api';
import { SubjectService } from '../../core/services/subject';

import {
  ChapterService,
  ChapterResponse
} from '../../core/services/chapter';

interface LearningChat {
  id: number;
  title: string;
  progress: number;
  lastActivity: string;
  completed: boolean;
}

interface Chapter {
  id: number;
  title: string;
  chats: LearningChat[];
}

interface Subject {
  id: number;
  name: string;
  icon: string;
  chapters: Chapter[];
}

type LibraryTab =
  | 'classes'
  | 'notes'
  | 'doubts'
  | 'timeline';

@Component({
  selector: 'app-learning-library',
  standalone: true,
  imports: [
    RouterLink,
    ChapterNotes,
    ChapterDoubts,
    ChapterTimeline,
    MatIconModule,
    BackButton
  ],
  templateUrl: './learning-library.html',
  styleUrl: './learning-library.scss'
})
export class LearningLibrary implements OnInit {

  readonly lessonService = inject(LessonService);

  private readonly lessonApi = inject(LessonApiService);
  private readonly subjectService = inject(SubjectService);
  private readonly chapterService = inject(ChapterService);

  readonly subjects = signal<Subject[]>([]);


private readonly enrollmentService =
  inject(StudentEnrollmentService);

readonly enrolledSubjectIds =
  signal<Set<number>>(new Set());

readonly enrollmentLoading = signal(false);
readonly enrollmentError = signal('');

readonly libraryView =
  signal<'all' | 'started'>('started');

readonly isMyLearning = computed(
  () => this.libraryView() === 'started'
);


readonly enrolledSubjects = computed(() => {
  const enrolledIds = this.enrolledSubjectIds();

  const startedLessonIds = new Set(
    this.lessonService.progressRecords().map(
      progress => progress.lessonId
    )
  );

  return this.subjects().filter(subject =>
    enrolledIds.has(subject.id) ||
    subject.chapters.some(chapter =>
      chapter.chats.some(chat =>
        startedLessonIds.has(chat.id)
      )
    )
  );
});



setLibraryView(view: 'all' | 'started'): void {
  this.libraryView.set(view);

  // Clear search when switching library views.
  this.searchQuery.set('');

  // Close any previously expanded selections.
  this.selectedSubjectId.set(null);
  this.selectedChapterId.set(null);
  this.selectedCustomCourseId.set(null);
  this.selectedCustomModuleId.set(null);

  this.activeTab.set('classes');
}


selectSubject(subject: Subject): void {
  if (this.selectedSubjectId() === subject.id) {
    this.selectedSubjectId.set(null);
    this.selectedChapterId.set(null);
    this.activeTab.set('classes');
    return;
  }

  // Close any selected custom AI course.
  this.selectedCustomCourseId.set(null);
  this.selectedCustomModuleId.set(null);

  // Select the regular subject.
  this.selectedSubjectId.set(subject.id);

  // Automatically open its first chapter.
  const firstChapter = subject.chapters[0];

  this.selectedChapterId.set(
    firstChapter ? firstChapter.id : null
  );

  this.activeTab.set('classes');
}

readonly showStudyTabs = computed(
  () => this.libraryView() === 'started'
);



private readonly courseApi = inject(CourseApiService);

readonly customCourses = signal<CustomCourseResponse[]>([]);

readonly selectedCustomCourseId = signal<string | null>(null);

readonly selectedCustomModuleId = signal<string | null>(null);

readonly filteredCustomCourses = computed(() => {
  const query = this.searchQuery().trim().toLowerCase();
  const courses = this.customCourses();
  if (!query) return courses;
  return courses.filter(course =>
    course.title.toLowerCase().includes(query) ||
    course.topic.toLowerCase().includes(query) ||
    course.modules.some(module =>
      module.title.toLowerCase().includes(query) ||
      module.lessons.some(lesson =>
        lesson.title.toLowerCase().includes(query)
      )
    )
  );
});

readonly selectedCustomCourseVisible = computed(() =>
  this.filteredCustomCourses().some(
    course => course.id === this.selectedCustomCourseId()
  )
);

readonly selectedCustomCourse = computed(() =>
  this.customCourses().find(
    course => course.id === this.selectedCustomCourseId()
  ) ?? null
);

readonly selectedCustomModule = computed(() =>
  this.selectedCustomCourse()?.modules.find(
    module => module.id === this.selectedCustomModuleId()
  ) ?? null
);

selectCustomCourse(courseId: string): void {
  if (this.selectedCustomCourseId() === courseId) {
    this.selectedCustomCourseId.set(null);
    this.selectedCustomModuleId.set(null);
    return;
  }

  this.selectedSubjectId.set(null);
  this.selectedChapterId.set(null);

  this.selectedCustomCourseId.set(courseId);
  this.selectedCustomModuleId.set(null);
}


selectCustomModule(moduleId: string): void {
  this.selectedCustomModuleId.update(current =>
    current === moduleId ? null : moduleId
  );

  this.activeTab.set('classes');
  this.lessonStartError.set('');
}



private readonly router = inject(Router);

private readonly learningPathService =
  inject(LearningPathService);

readonly startingLessonId = signal<string | null>(null);
readonly lessonStartError = signal('');

async startCustomLesson(
  module: CustomCourseModuleResponse,
  lesson: CustomCourseLessonResponse
): Promise<void> {
  const course = this.selectedCustomCourse();

  if (!course || this.startingLessonId() !== null) {
    return;
  }

  this.lessonStartError.set('');
  this.startingLessonId.set(lesson.id);

  try {
    const response = await firstValueFrom(
      this.learningPathService.prepareLesson({
        courseId: course.id,
        courseTopic: course.topic,
        courseGoal: course.goal,
        level: course.level,
        moduleId: module.id,
        moduleTitle: module.title,
        lessonId: lesson.id,
        lessonTitle: lesson.title
      })
    );

    await this.router.navigate([
      '/classroom',
      response.lessonId
    ]);

  } catch (error) {
    

    this.lessonStartError.set(
      'Unable to prepare this lesson. Please try again.'
    );

  } finally {
    this.startingLessonId.set(null);
  }
}




readonly myLearningSubjects = computed(() => {
  const courses = this.customCourses();

  const generatedSubjectIds = new Set<number>();
  const generatedLessonIds = new Set<number>();

  for (const course of courses) {
    if (course.classroomSubjectId != null) {
      generatedSubjectIds.add(course.classroomSubjectId);
    }

    for (const module of course.modules) {
      for (const lesson of module.lessons) {
        if (lesson.classroomLessonId != null) {
          generatedLessonIds.add(lesson.classroomLessonId);
        }
      }
    }
  }

  return this.enrolledSubjects().filter(subject => {
    if (generatedSubjectIds.has(subject.id)) {
      return false;
    }

    const belongsToCustomCourse = subject.chapters.some(
      chapter => chapter.chats.some(
        chat => generatedLessonIds.has(chat.id)
      )
    );

    return !belongsToCustomCourse;
  });
});





selectChapter(
  subjectId: number,
  chapterId: number
): void {
  // Clicking an open chapter closes it.
  if (
    this.selectedSubjectId() === subjectId &&
    this.selectedChapterId() === chapterId
  ) {
    this.selectedChapterId.set(null);
    return;
  }

  this.selectedCustomCourseId.set(null);
  this.selectedCustomModuleId.set(null);
  this.selectedSubjectId.set(subjectId);
  this.selectedChapterId.set(chapterId);
  this.activeTab.set('classes');
}

readonly selectedSubject = computed(() => {
  const id = this.selectedSubjectId();

  if (id === null) {
    return null;
  }

  return this.filteredSubjects().find(
    subject => subject.id === id
  ) ?? null;
});

readonly selectedChapter = computed(() => {
  const subject = this.selectedSubject();
  const chapterId = this.selectedChapterId();

  if (!subject || chapterId === null) {
    return null;
  }

  return subject.chapters.find(
    chapter => chapter.id === chapterId
  ) ?? null;
});



readonly visibleSubjects = computed(() =>
  this.isMyLearning()
    ? this.myLearningSubjects()
    : this.subjects()
);


readonly startedSubjectIds = computed(() =>
  new Set(
    this.subjects()
      .filter(subject =>
        subject.chapters.some(chapter =>
          chapter.chats.some(chat =>
            this.hasStartedLesson(chat.id)
          )
        )
      )
      .map(subject => subject.id)
  )
);

readonly enrolledSubjectCount = computed(
  () => this.enrolledSubjects().length
);

isEnrolled(subjectId: number): boolean {
  return this.enrolledSubjectIds().has(subjectId);
}


async loadEnrollments(): Promise<void> {
  this.enrollmentError.set('');

  try {
    const ids =
      await this.enrollmentService.getMySubjectIds();

    this.enrolledSubjectIds.set(new Set(ids));

  } catch (error) {
    

    this.enrollmentError.set(
      'Unable to load your enrolled learning paths.'
    );

    throw error;
  }
}



readonly allSubjects = computed(
  () => this.subjects()
);

readonly startedSubjects = computed(() =>
  this.subjects()
    .map(subject => ({
      ...subject,
      chapters: subject.chapters
        .map(chapter => ({
          ...chapter,
          chats: chapter.chats.filter(chat =>
            this.hasStartedLesson(chat.id)
          )
        }))
        .filter(chapter => chapter.chats.length > 0)
    }))
    .filter(subject => subject.chapters.length > 0)
);



  readonly loading = signal(false);
  readonly errorMessage = signal('');

  readonly searchQuery = signal('');

  readonly selectedSubjectId =
    signal<number | null>(null);

  readonly selectedChapterId =
    signal<number | null>(null);

  readonly activeTab =
    signal<LibraryTab>('classes');



readonly totalClasses = computed(() => {
  const catalogIds = new Set(
    this.subjects().flatMap(subject =>
      subject.chapters.flatMap(chapter =>
        chapter.chats.map(chat => chat.id)
      )
    )
  );

  return this.lessonService.progressRecords()
    .filter(progress =>
      catalogIds.has(progress.lessonId)
    ).length;
});

readonly completedClasses = computed(() => {
  const catalogIds = new Set(
    this.subjects().flatMap(subject =>
      subject.chapters.flatMap(chapter =>
        chapter.chats.map(chat => chat.id)
      )
    )
  );

  return this.lessonService.progressRecords()
    .filter(progress =>
      catalogIds.has(progress.lessonId) &&
      progress.completed
    ).length;
});


  

readonly filteredSubjects = computed(() => {
  const query = this.searchQuery()
    .trim()
    .toLowerCase();

  const subjects = this.visibleSubjects();

  if (!query) {
    return subjects;
  }

  return subjects.filter(subject =>
    subject.name.toLowerCase().includes(query) ||
    subject.chapters.some(chapter =>
      chapter.title.toLowerCase().includes(query) ||
      chapter.chats.some(lesson =>
        lesson.title.toLowerCase().includes(query)
      )
    )
  );
});


async addToMyLearning(subjectId: number): Promise<void> {
  if (this.enrollmentLoading()) return;

  this.enrollmentLoading.set(true);
  this.enrollmentError.set('');

  try {
    await this.enrollmentService.enroll(subjectId);

    await this.loadEnrollments();

    this.setLibraryView('started');

    const subject = this.enrolledSubjects()
      .find(item => item.id === subjectId);

    if (subject) {
      this.selectSubject(subject);
    }

  } catch (error) {
  
    this.enrollmentError.set(
      'Unable to add this learning path. Please try again.'
    );

  } finally {
    this.enrollmentLoading.set(false);
  }
}

async dropLearningPath(subjectId: number): Promise<void> {
  if (this.enrollmentLoading()) return;

  this.enrollmentLoading.set(true);
  this.enrollmentError.set('');

  try {
    await this.enrollmentService.drop(subjectId);

    await this.loadEnrollments();

    this.setLibraryView('started');

  } catch (error) {

    this.enrollmentError.set(
      'Unable to remove this learning path. Please try again.'
    );

  } finally {
    this.enrollmentLoading.set(false);
  }
}




  async ngOnInit(): Promise<void> {
    await this.loadLibrary();
  }

  async loadLibrary(): Promise<void> {
    if (this.loading()) {
      return;
    }

    this.loading.set(true);
    this.errorMessage.set('');

    try {
 

      // Refresh the lesson catalog from Oracle.
      // This includes newly prepared custom lessons.
      await this.lessonService.refreshLessons();
      await this.loadEnrollments();

      // Refresh the student's saved progress from Oracle.
      await this.lessonService.refreshProgress();

      
const [
  subjectsResponse,
  chaptersResponse,
  lessonsResponse,
  coursesResponse
] = await Promise.all([
  firstValueFrom(this.subjectService.getSubjects()),
  firstValueFrom(this.chapterService.getAllChapters()),
  firstValueFrom(this.lessonApi.getAllLessons()),
  firstValueFrom(this.courseApi.getMyCourses())
]);


this.customCourses.set(coursesResponse);

      
const availableLessons = lessonsResponse;

      const lessonsByChapter =
        new Map<number, LearningChat[]>();

      const orderedLessons = [...availableLessons].sort(
        (a, b) =>
          a.lessonOrder - b.lessonOrder
      );

      for (const lesson of orderedLessons) {

        const progress =
          this.lessonService.getProgress(
            lesson.id
          );

        const chats =
          lessonsByChapter.get(
            lesson.chapterId
          ) ?? [];

        chats.push({
          id: lesson.id,
          title: lesson.title,
          progress: progress?.completed ? 100 : 0,

          lastActivity: progress
            ? this.formatLastActivity(
                progress.updatedAt
              )
            : 'Not started',

          completed: progress?.completed ?? false
        });

        lessonsByChapter.set(
          lesson.chapterId,
          chats
        );
      }
      const chaptersBySubject =
        new Map<number, Chapter[]>();

      for (const chapter of chaptersResponse) {

        const chats =
          lessonsByChapter.get(
            chapter.id
          ) ?? [];

        const chapters =
          chaptersBySubject.get(
            chapter.subjectId
          ) ?? [];

        chapters.push({
          id: chapter.id,
          title: chapter.title,
          chats
        });

        chaptersBySubject.set(
          chapter.subjectId,
          chapters
        );
      }

      const chapterOrder = new Map<
        number,
        number
      >(
        chaptersResponse.map(
          (chapter: ChapterResponse) => [
            chapter.id,
            chapter.chapterOrder
          ]
        )
      );
      const librarySubjects: Subject[] =
  subjectsResponse.map(subject => {

    const chapters = [
      ...(chaptersBySubject.get(subject.id) ?? [])
    ];

    chapters.sort(
      (a, b) =>
        (chapterOrder.get(a.id) ?? 0) -
        (chapterOrder.get(b.id) ?? 0)
    );

    return {
      id: subject.id,
      name: subject.name,
      icon: '',
      chapters
    };
  });

      this.subjects.set(librarySubjects);

     
const selectedSubject = this.visibleSubjects().find(
  subject => subject.id === this.selectedSubjectId()
);

if (!selectedSubject) {
  this.selectedSubjectId.set(null);
  this.selectedChapterId.set(null);
} else {
  const selectedChapter = selectedSubject.chapters.find(
    chapter => chapter.id === this.selectedChapterId()
  );

  if (!selectedChapter) {
    this.selectedChapterId.set(null);
  }
}

    } catch (error: unknown) {
      this.errorMessage.set(
        'Unable to load your learning library. Please try again.'
      );

    } finally {
      this.loading.set(false);
    }
  }

  getClassProgress(lessonId: number): number {
    // A completed lesson is always 100%.
    if (this.isLessonCompleted(lessonId)) {
      return 100;
    }

    // The Library does not load teaching-step counts
    // for every lesson, so avoid a misleading
    // partial percentage.
    return 0;
  }

  hasStartedLesson(lessonId: number): boolean {
    return this.lessonService.getProgress(
      lessonId
    ) !== null;
  }

  isLessonCompleted(lessonId: number): boolean {
    return this.lessonService.getProgress(
      lessonId
    )?.completed ?? false;
  }

  getLessonActionLabel(
    lessonId: number
  ): string {
    if (this.isLessonCompleted(lessonId)) {
      return 'Review Lesson';
    }

    if (this.hasStartedLesson(lessonId)) {
      return 'Continue Learning';
    }

    return 'Start Learning';
  }

  selectTab(tab: LibraryTab): void {
    this.activeTab.set(tab);
  }



  updateSearch(value: string): void {
    this.searchQuery.set(value);
  }

  private formatLastActivity(
    value: string
  ): string {
    if (!value) {
      return 'Not started';
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return 'Recently';
    }

    return date.toLocaleDateString();
  }


}
