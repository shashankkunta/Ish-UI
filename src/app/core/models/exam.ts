
export type ExamSubject =
  | 'Mathematics'
  | 'Physics'
  | 'Chemistry';

export type ExamType = 'chapter' | 'subject' | 'adaptive';

export type ExamDifficulty =
  | 'easy'
  | 'medium'
  | 'hard';

export interface ExamQuestion {
  id: number;
  question: string;
  options: string[];
  correctAnswerIndex: number;
  explanation: string;
  difficulty: ExamDifficulty;
  topic?: string;
}

export interface Exam {
  id: number;
  title: string;
  subject: ExamSubject;
  type: ExamType;
  chapterId?: number;
  description: string;
  durationMinutes: number;
  passingPercentage: number;
  questions: ExamQuestion[];
}

export interface ExamAnswer {
  questionId: number;
  selectedAnswerIndex: number | null;
}

export interface ExamQuestionResult {
  questionId: number;
  question: string;
  options: string[];
  selectedAnswerIndex: number | null;
  correctAnswerIndex: number;
  isCorrect: boolean;
  explanation: string;
  topic?: string;
difficulty?: ExamDifficulty;
}

export interface ExamAttempt {
  id: string;
  examId: number;
  examTitle: string;
  subject: ExamSubject;
  answers: ExamAnswer[];
  results: ExamQuestionResult[];
  totalQuestions: number;
  correctAnswers: number;
  scorePercentage: number;
  passed: boolean;
  startedAt: string;
  submittedAt: string;
  timeTakenSeconds: number;
}



export interface ExamDraft {
  examId: number;
  startedAt: string;
  deadlineAt: string;
  answers: ExamAnswer[];
  currentQuestionIndex: number;
}