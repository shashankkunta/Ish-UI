import { environment } from '../../../environments/environment';

import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, Observable } from 'rxjs';

import {
  BackendExamDetails,
  BackendExamResult,
  CreateBackendExamRequest,
  CreateBackendExamResponse,
  GenerateBackendExamResponse,
  SubmitBackendExamRequest,
  BackendExamHistoryResponse,
  SubmitBackendExamResponse,
  BackendWeakTopicResponse
} from '../models/backend-exam';

@Injectable({
  providedIn: 'root'
})
export class BackendExamService {

  private readonly http = inject(HttpClient);

  private readonly baseUrl = `${environment.apiUrl}/exams/attempts`;

  createExam(
    request: CreateBackendExamRequest
  ): Promise<CreateBackendExamResponse> {
    return firstValueFrom(
      this.http.post<CreateBackendExamResponse>(
        this.baseUrl,
        request
      )
    );
  }

  generateQuestions(
    attemptId: number
  ): Promise<GenerateBackendExamResponse> {
    return firstValueFrom(
      this.http.post<GenerateBackendExamResponse>(
        `${this.baseUrl}/${attemptId}/generate`,
        {}
      )
    );
  }


getExamHistory(): Observable<BackendExamHistoryResponse> {
  return this.http.get<BackendExamHistoryResponse>(
    `${this.baseUrl}/history`
  );
}


getWeakTopics(): Observable<BackendWeakTopicResponse> {
  return this.http.get<BackendWeakTopicResponse>(
    `${this.baseUrl}/weak-topics`
  );
}

  

  getExam(
    attemptId: number
  ): Promise<BackendExamDetails> {
    return firstValueFrom(
      this.http.get<BackendExamDetails>(
        `${this.baseUrl}/${attemptId}`
      )
    );
  }

  submitExam(
    attemptId: number,
    request: SubmitBackendExamRequest
  ): Promise<SubmitBackendExamResponse> {
    return firstValueFrom(
      this.http.post<SubmitBackendExamResponse>(
        `${this.baseUrl}/${attemptId}/submit`,
        request
      )
    );
  }

  getResult(
    attemptId: number
  ): Promise<BackendExamResult> {
    return firstValueFrom(
      this.http.get<BackendExamResult>(
        `${this.baseUrl}/${attemptId}/result`
      )
    );
  }
}
