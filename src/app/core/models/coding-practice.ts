// ============================================
// CODING PRACTICE LANGUAGE
// ============================================

export type CodingPracticeLanguage =
  | 'java'
  | 'python'
  | 'javascript'
  | 'typescript'
  | 'sql';

// ============================================
// SUPPORTED AI EXERCISE LANGUAGES
// ============================================

export type CodingExerciseLanguage =
  Exclude<CodingPracticeLanguage, 'sql'>;

// ============================================
// DIFFICULTY
// ============================================

export type CodingPracticeDifficulty =
  | 'BEGINNER'
  | 'INTERMEDIATE'
  | 'ADVANCED';

// ============================================
// VALIDATION STATUS
// ============================================

export type CodingPracticeValidationStatus =
  | 'PENDING'
  | 'VALIDATED'
  | 'INVALID';

// ============================================
// GENERATE EXERCISE REQUEST
// ============================================

export interface GenerateCodingExerciseRequest {

  language: CodingExerciseLanguage;

  difficulty: CodingPracticeDifficulty;

}

// ============================================
// PUBLIC TEST CASE / EXAMPLE
// ============================================

export interface CodingPracticeExampleResponse {

  id: number;

  name: string;

  input: string;

  expectedOutput: string;

  displayOrder: number;

}

// ============================================
// COMPLETE CODING EXERCISE
// ============================================

export interface CodingPracticeExerciseResponse {

  exerciseId: number;

  lessonId: number;

  stepId: number;

  language: CodingPracticeLanguage;

  difficulty: CodingPracticeDifficulty;

  title: string;

  description: string;

  starterCode: string;

  constraints: string[];

  hints: string[];

  examples: CodingPracticeExampleResponse[];

  totalTestCases: number;

  validationStatus: CodingPracticeValidationStatus;

  verificationAvailable: boolean;

  createdAt: string;

}

// ============================================
// EXERCISE HISTORY SUMMARY
// ============================================

export interface CodingPracticeExerciseSummaryResponse {

  exerciseId: number;

  lessonId: number;

  stepId: number;

  language: CodingPracticeLanguage;

  difficulty: CodingPracticeDifficulty;

  title: string;

  validationStatus: CodingPracticeValidationStatus;

  createdAt: string;

}

// ============================================
// PAGINATED EXERCISE HISTORY
// ============================================

export interface CodingPracticeExercisePageResponse {

  content: CodingPracticeExerciseSummaryResponse[];

  page: number;

  size: number;

  totalElements: number;

  totalPages: number;

  first: boolean;

  last: boolean;

}

// ============================================
// EXERCISE HISTORY FILTERS
// ============================================

export interface CodingPracticeHistoryOptions {

  language?: CodingPracticeLanguage;

  page?: number;

  size?: number;

}

// ============================================
// CODING PRACTICE UI STATE
// ============================================

export type CodingPracticeExerciseState =
  | 'IDLE'
  | 'GENERATING'
  | 'LOADING'
  | 'READY'
  | 'ERROR';

// ============================================
// CODING PRACTICE MODE
// ============================================

export type CodingPracticeMode =
  | 'FREE_PRACTICE'
  | 'AI_EXERCISE';

// ============================================
// EXERCISE PANEL TABS
// ============================================

export type CodingPracticeExerciseTab =
  | 'PROBLEM'
  | 'HINTS'
  | 'HISTORY';

// ============================================
// DIFFICULTY OPTIONS
// ============================================

export const CODING_PRACTICE_DIFFICULTIES:
  ReadonlyArray<{
    value: CodingPracticeDifficulty;
    label: string;
  }> = [

    {
      value: 'BEGINNER',
      label: 'Beginner'
    },

    {
      value: 'INTERMEDIATE',
      label: 'Intermediate'
    },

    {
      value: 'ADVANCED',
      label: 'Advanced'
    }

  ];

// ============================================
// SUPPORTED EXERCISE LANGUAGE CHECK
// ============================================

export function isCodingExerciseLanguage(
  language: string
): language is CodingExerciseLanguage {

  return language === 'java'
    || language === 'python'
    || language === 'javascript'
    || language === 'typescript';

}