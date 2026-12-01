
export type BackendExamMode = 'PRACTICE' | 'EXAM';

export type BackendExamDifficulty =
  | 'EASY'
  | 'MEDIUM'
  | 'HARD'
  | 'MIXED';

export type BackendExamStatus =
  | 'CREATING'
  | 'READY'
  | 'IN_PROGRESS'
  | 'SUBMITTED'
  | 'FAILED';

export interface CreateBackendExamRequest {
  subjectId: number;
  lessonIds: number[];
  mode: BackendExamMode;
  difficulty: BackendExamDifficulty;
  questionCount: number;
  focusTopic?: string;
}

export interface CreateBackendExamResponse {
  attemptId: number;
  subjectId: number;
  mode: BackendExamMode;
  difficulty: BackendExamDifficulty;
  questionCount: number;
  status: BackendExamStatus;
  createdAt: string;
}

export interface GenerateBackendExamResponse {
  attemptId: number;
  status: BackendExamStatus;
  generatedQuestions: number;
}

export interface BackendExamQuestion {
  id: number;
  questionOrder: number;
  question: string;
  options: string[];
  difficulty: Exclude<BackendExamDifficulty, 'MIXED'>;
  topic: string;
}

export interface BackendExamDetails {
  attemptId: number;
  subjectId: number;
  mode: BackendExamMode;
  difficulty: BackendExamDifficulty;
  status: BackendExamStatus;
  questionCount: number;
  passingPercentage: number;
  startedAt: string | null;
  deadlineAt: string | null;
  questions: BackendExamQuestion[];
}

export interface BackendExamAnswer {
  questionId: number;
  selectedAnswerIndex: number | null;
}

export interface SubmitBackendExamRequest {
  answers: BackendExamAnswer[];
}

export interface SubmitBackendExamResponse {
  attemptId: number;
  status: BackendExamStatus;
  totalQuestions: number;
  correctAnswers: number;
  scorePercentage: number;
  passed: boolean;
  submittedAt: string;
}

export interface BackendExamQuestionResult {
  questionId: number;
  questionOrder: number;
  lessonId: number | null;
  question: string;
  options: string[];
  selectedAnswerIndex: number | null;
  correctAnswerIndex: number;
  correct: boolean;
  explanation: string | null;
  difficulty: Exclude<BackendExamDifficulty, 'MIXED'>;
  topic: string | null;
}

export interface BackendExamResult {
  attemptId: number;
  subjectId: number;
  mode: BackendExamMode;
  difficulty: BackendExamDifficulty;
  status: BackendExamStatus;
  totalQuestions: number;
  answeredQuestions: number;
  skippedQuestions: number;
  correctAnswers: number;
  incorrectAnswers: number;
  scorePercentage: number;
  passingPercentage: number;
  passed: boolean;
  startedAt: string | null;
  submittedAt: string;
  questions: BackendExamQuestionResult[];
}


export interface BackendExamHistoryItem {
  attemptId: number;
  subjectId: number;
  mode: 'PRACTICE' | 'EXAM';
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | 'MIXED';
  totalQuestions: number;
  correctAnswers: number;
  scorePercentage: number;
  passed: boolean;
  submittedAt: string;
}

export interface BackendExamHistoryResponse {
  totalAttempts: number;
  attempts: BackendExamHistoryItem[];
}


export interface BackendTopicPerformance {
  subjectId: number;
  topic: string;
  totalQuestions: number;
  correctAnswers: number;
  incorrectAnswers: number;
  skippedQuestions: number;
  accuracyPercentage: number;
  needsReview: boolean;
  lessonId: number | null;
}

export interface BackendWeakTopicResponse {
  totalTopics: number;
  topicsNeedingReview: number;
  topics: BackendTopicPerformance[];
}
