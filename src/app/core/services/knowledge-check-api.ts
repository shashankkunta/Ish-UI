import { environment } from '../../../environments/environment';
import {
  inject,
  Injectable
} from '@angular/core';

import {
  HttpClient
} from '@angular/common/http';

import {
  Observable
} from 'rxjs';

import type {
  KnowledgeCheckDifficulty,
  KnowledgeCheckGenerateRequest,
  KnowledgeCheckQuestionResponse,
  KnowledgeCheckEvaluateRequest,
  KnowledgeCheckEvaluationResponse
} from '../models/knowledge-check';

@Injectable({
  providedIn: 'root'
})
export class KnowledgeCheckApiService {

  private readonly http = inject(HttpClient);

  private readonly baseUrl =
    `${environment.apiUrl}/lessons`;

  // ==================================================
  // GENERATE KNOWLEDGE CHECK QUESTION
  // ==================================================

  generateQuestion(

    lessonId: number,

    stepId: number,

    difficulty: KnowledgeCheckDifficulty = 'BASIC'

  ): Observable<KnowledgeCheckQuestionResponse> {

    const request: KnowledgeCheckGenerateRequest = {

      difficulty

    };

    return this.http.post<KnowledgeCheckQuestionResponse>(

      `${this.getKnowledgeCheckUrl(
        lessonId,
        stepId
      )}/generate`,

      request

    );
  }

  // ==================================================
  // EVALUATE STUDENT ANSWER
  // ==================================================

  evaluateAnswer(

    lessonId: number,

    stepId: number,

    questionId: number,

    studentAnswer: string

  ): Observable<KnowledgeCheckEvaluationResponse> {

    const request: KnowledgeCheckEvaluateRequest = {

      questionId,

      studentAnswer: studentAnswer.trim()

    };

    return this.http.post<KnowledgeCheckEvaluationResponse>(

      `${this.getKnowledgeCheckUrl(
        lessonId,
        stepId
      )}/evaluate`,

      request

    );
  }

  // ==================================================
  // BUILD KNOWLEDGE CHECK API URL
  // ==================================================

  private getKnowledgeCheckUrl(

    lessonId: number,

    stepId: number

  ): string {

    return (

      `${this.baseUrl}/${lessonId}` +

      `/steps/${stepId}/knowledge-checks`

    );
  }
}