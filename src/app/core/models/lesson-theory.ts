
export interface LessonTheoryExample {
  title: string;
  explanation: string;
  code: string | null;
  language: string | null;
}

export interface LessonTheoryPracticeQuestion {
  question: string;
  answer: string;
}

export interface LessonTheoryContent {
  introduction: string;
  theory: string;
  whyItMatters: string;
  howItWorks: string;
  realWorldAnalogy: string;

  examples: LessonTheoryExample[];

  commonMistakes: string[];

  keyTakeaways: string[];

  practiceQuestions: LessonTheoryPracticeQuestion[];

  teachingSentences: string[];
}

export interface LessonTheoryResponse {
  lessonId: number;
  stepId: number;
  title: string;

  content: LessonTheoryContent;

  provider: string | null;
  model: string | null;

  cached: boolean;
}

export type LessonTheoryTab =
  | 'theory'
  | 'examples'
  | 'practice'
  | 'summary';

export type LessonTheoryLoadingState =
  | 'idle'
  | 'loading'
  | 'generating'
  | 'ready'
  | 'error';
