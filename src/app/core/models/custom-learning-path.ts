export type CourseLevel =
  | 'beginner'
  | 'intermediate'
  | 'advanced';

export interface CourseLesson {
  id: string;
  title: string;
  completed: boolean;
  classroomLessonId: number | null;

  // Educational metadata
  description?: string | null;
  learningObjectives?: string[];
  prerequisites?: string[];
  requiredConcepts?: string[];

  // Learning time estimates
  estimatedTeachingMinutes?: number | null;
  estimatedPracticeMinutes?: number | null;
  estimatedTotalMinutes?: number | null;
}

export interface CourseModule {
  id: string;
  title: string;
  lessons: CourseLesson[];
}

export interface CustomLearningPath {
  id: string;
  title: string;
  goal: string;
  topic: string;
  level: CourseLevel;

  durationWeeks: number;
  hoursPerDay: number;

  status: 'active' | 'paused' | 'completed';

  createdAt: string;

  modules: CourseModule[];

  schedule?: CourseSchedule | null;

  // Personalized schedule
  studyDaysPerWeek?: number;

  // Learning estimates
  totalLessons?: number;
  totalTeachingMinutes?: number;
  totalPracticeMinutes?: number;
  estimatedRevisionMinutes?: number;
  estimatedAssessmentMinutes?: number;
  estimatedProjectMinutes?: number;
  totalEstimatedMinutes?: number;
  totalEstimatedHours?: number;
}

export interface CourseDraft {
  goal: string;
  topic: string;
  level: CourseLevel;

  durationWeeks: number;
  hoursPerDay: number;

  modules: CourseModule[];

  // Schedule recommendation
  requestedDurationWeeks?: number | null;
  recommendedDurationWeeks?: number;
  studyDaysPerWeek?: number;

  // Curriculum statistics
  totalLessons?: number;

  // Learning effort breakdown
  totalTeachingMinutes?: number;
  totalPracticeMinutes?: number;
  estimatedRevisionMinutes?: number;
  estimatedAssessmentMinutes?: number;
  estimatedProjectMinutes?: number;

  // Overall learning effort
  totalEstimatedMinutes?: number;
  totalEstimatedHours?: number;

  // Student availability
  requestedAvailableHours?: number | null;

  // Schedule validation
  scheduleConflict?: boolean;
  persistenceCompatible?: boolean;

  // Ish recommendation
  recommendation?: string | null;
}

export interface CourseSchedule {
  version: number;
  studyDaysMask: number;
  startDate: string;
  targetEndDate: string;
  pausedAt: string | null;
  totalPausedSeconds: number;
  updatedAt: string;
  knownRemainingMinutes: number;
  unknownDurationLessons: number;
}
export interface ScheduleUpdateRequest {
  version: number;
  title: string;
  durationWeeks: number;
  hoursPerDay: number;
  studyDaysMask: number;
}
export interface CourseRevision {
  id: string;
  changeType: string;
  previousValues: string;
  newValues: string;
  createdAt: string;
}

export interface ArchivedItem { id: string; moduleId: string | null; title: string; archived: boolean; parentArchived: boolean; archivedAt: string | null; }
export interface CurriculumOperation { type: string; itemId: string | null; module: {title: string; lessons: CourseLesson[]} | null; lesson: CourseLesson | null; goal: string | null; }
export interface CurriculumPreview { id: string; version: number; status: string; expiresAt: string; proposal: { explanation: string; operations: CurriculumOperation[] }; }

export interface OrderDirection { allowed: boolean; reason: string; advice: string | null; }
export interface CourseDependencyStatus { movements: {id: string; moduleId: string | null; up: OrderDirection; down: OrderDirection}[]; status: "PENDING" | "VERIFIED" | "STALE"; version: number; }
