import { environment } from '../../../environments/environment';

import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface StudentProgressResponse {
  id: number;
  userId: number;
  lessonId: number;
  stepIndex: number;
  completed: boolean;
  updatedAt: string;
}

export interface SaveProgressRequest {
  stepIndex: number;
  completed: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class ProgressApiService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/progress`;

  getMyProgress(): Observable<StudentProgressResponse[]> {
    return this.http.get<StudentProgressResponse[]>(
      `${this.apiUrl}/me`
    );
  }

  saveProgress(
    lessonId: number,
    request: SaveProgressRequest
  ): Observable<StudentProgressResponse> {
    return this.http.put<StudentProgressResponse>(
      `${this.apiUrl}/lessons/${lessonId}`,
      request
    );
  }
}
