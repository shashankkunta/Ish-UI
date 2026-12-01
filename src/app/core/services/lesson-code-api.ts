import { environment } from '../../../environments/environment';

import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

// =============================================
// EXISTING CODE TEACHING ACTIONS
// =============================================

export interface CodeTeachingAction {
  sentenceIndex: number;
  actionType: 'HIGHLIGHT_LINES' | 'CLEAR_HIGHLIGHT';
  startLine: number | null;
  endLine: number | null;
}

// =============================================
// GEMINI-GENERATED TEACHING EVENTS
// =============================================

export interface CodeTeachingEvent {
  sentenceIndex: number;
  narration: string;
  startLine: number | null;
  endLine: number | null;
}

// =============================================
// CODE EXAMPLE
// =============================================

export interface LessonCodeExample {
  id: number;
  fileName: string;
  language: string;
  sourceCode: string;
  exampleOrder: number;

  // Existing code-highlighting actions.
  actions: CodeTeachingAction[];

  // AI-generated narration saved in Oracle.
  teachingEvents: CodeTeachingEvent[];
}

// =============================================
// STEP CODE RESPONSE
// =============================================

export interface LessonStepCodeResponse {
  stepId: number;
  examples: LessonCodeExample[];
}

@Injectable({
  providedIn: 'root'
})
export class LessonCodeApiService {

  private readonly http = inject(HttpClient);

  private readonly baseUrl =
    `${environment.apiUrl}/lessons`;

  // =============================================
  // GET CODE + SAVED TEACHING NARRATION
  // =============================================

  getStepCode(
    lessonId: number,
    stepId: number
  ): Observable<LessonStepCodeResponse> {

    return this.http.get<LessonStepCodeResponse>(
      `${this.baseUrl}/${lessonId}/steps/${stepId}/code`
    );
  }

  // =============================================
  // GENERATE GEMINI CODE TEACHING NARRATION
  // =============================================

  generateStepCodeTeaching(
    lessonId: number,
    stepId: number
  ): Observable<LessonStepCodeResponse> {

    return this.http.post<LessonStepCodeResponse>(
      `${this.baseUrl}/${lessonId}/steps/${stepId}/code/generate`,
      {}
    );
  }
}
