export type LessonGenerationStatus =
  | 'NOT_STARTED'
  | 'QUEUED'
  | 'PLANNING'
  | 'GENERATING'
  | 'PUBLISHING'
  | 'READY'
  | 'RETRY_REQUIRED'
  | 'RETRY_LIMIT_REACHED'
  | 'FAILED';

export interface LessonGenerationStatusResponse {
  lessonId: number;
  planId: number | null;

  status: LessonGenerationStatus;

  totalSections: number;
  completedSections: number;
  pendingSections: number;
  generatingSections: number;
  failedSections: number;

  progressPercentage: number;

  ready: boolean;
  canRetry: boolean;

  message: string;
}