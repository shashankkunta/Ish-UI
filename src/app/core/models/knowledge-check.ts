// =====================================================
// KNOWLEDGE CHECK DIFFICULTY
// =====================================================

export type KnowledgeCheckDifficulty =
  | 'BASIC'
  | 'INTERMEDIATE'
  | 'ADVANCED';

// =====================================================
// STUDENT ANSWER ASSESSMENT
// =====================================================

export type KnowledgeCheckAssessment =
  | 'CORRECT'
  | 'PARTIALLY_CORRECT'
  | 'INCORRECT';

// =====================================================
// KNOWLEDGE CHECK PREFERENCE
// =====================================================

export type KnowledgeCheckMode =
  | 'off'
  | 'adaptive'
  | 'frequent';

// =====================================================
// KNOWLEDGE CHECK SESSION STATE
// =====================================================

export type KnowledgeCheckState =
  | 'idle'
  | 'generating'
  | 'asking'
  | 'waiting-for-answer'
  | 'listening'
  | 'evaluating'
  | 'explaining'
  | 'feedback'
  | 'completed'
  | 'skipped'
  | 'error';

// =====================================================
// GENERATE QUESTION REQUEST
// =====================================================

export interface KnowledgeCheckGenerateRequest {

  difficulty: KnowledgeCheckDifficulty;

}

// =====================================================
// GENERATED QUESTION RESPONSE
// =====================================================

export interface KnowledgeCheckQuestionResponse {

  questionId: number;

  lessonId: number;

  stepId: number;

  question: string;

  difficulty: KnowledgeCheckDifficulty;

  hint: string;

  createdAt: string;

}

// =====================================================
// EVALUATE ANSWER REQUEST
// =====================================================

export interface KnowledgeCheckEvaluateRequest {

  questionId: number;

  studentAnswer: string;

}

// =====================================================
// EVALUATE ANSWER RESPONSE
// =====================================================

export interface KnowledgeCheckEvaluationResponse {

  attemptId: number;

  questionId: number;

  lessonId: number;

  stepId: number;

  attemptNumber: number;

  assessment: KnowledgeCheckAssessment;

  feedback: string;

  correctExplanation: string;

  encouragement: string;

  retryRecommended: boolean;

  answeredAt: string;

}

// =====================================================
// LOCAL CLASSROOM ATTEMPT
// =====================================================

export interface KnowledgeCheckAttempt {

  attemptNumber: number;

  studentAnswer: string;

  evaluation: KnowledgeCheckEvaluationResponse;

  answeredAt: string;

}