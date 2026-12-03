import { ClassroomQuestionStream } from './classroom-question-stream';
import { environment } from '../../../environments/environment';

import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface AskQuestionRequest {
  stepIndex: number;
  question: string;
}

export interface SaveLiveQuestionRequest {
  stepIndex: number;
  question: string;
  answer: string;
}

export interface StudentQuestionResponse {
  id: number;
  lessonId: number;
  stepIndex: number;
  question: string;
  answer: string;
  answerSource: string;
  createdAt: string;
}

@Injectable({
  providedIn: 'root'
})
export class StudentQuestionApiService {

  private readonly http = inject(HttpClient);
  private readonly stream = inject(ClassroomQuestionStream);

  streamQuestion(lessonId: number, request: AskQuestionRequest, signal: AbortSignal, onDelta: (text: string) => void, onSentence?: (text: string) => void): Promise<StudentQuestionResponse> {
    return this.stream.run(lessonId, request, signal, onDelta, onSentence);
  }

  private readonly baseUrl =
    `${environment.apiUrl}/lessons`;

  // ==========================================
  // EXISTING: ASK CLASSROOM QUESTION
  // ==========================================

  askQuestion(
    lessonId: number,
    request: AskQuestionRequest
  ): Observable<StudentQuestionResponse> {

    return this.http.post<StudentQuestionResponse>(
      `${this.baseUrl}/${lessonId}/questions`,
      request
    );
  }

  // ==========================================
  // EXISTING: GET LESSON QUESTION HISTORY
  // ==========================================

  getHistory(
    lessonId: number
  ): Observable<StudentQuestionResponse[]> {

    return this.http.get<StudentQuestionResponse[]>(
      `${this.baseUrl}/${lessonId}/questions`
    );
  }

  // ==========================================
  // NEW: SAVE GEMINI LIVE CONVERSATION
  // ==========================================

  saveLiveQuestion(
    lessonId: number,
    stepIndex: number,
    question: string,
    answer: string
  ): Observable<StudentQuestionResponse> {

    const request: SaveLiveQuestionRequest = {
      stepIndex,
      question: question.trim(),
      answer: answer.trim()
    };

    return this.http.post<StudentQuestionResponse>(
      `${this.baseUrl}/${lessonId}/questions/live`,
      request
    );
  }
}
