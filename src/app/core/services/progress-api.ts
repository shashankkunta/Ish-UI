import { environment } from '../../../environments/environment';

import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface PlaybackCheckpoint {
  phase: 'CONCEPT' | 'VISUAL' | 'LIVE_CODING';
  sentenceIndex: number;
  codeLineIndex: number;
  codeNarrationIndex: number;
  visualEventIndex: number;
}

export function validPlaybackCheckpoint(value: PlaybackCheckpoint | null | undefined): value is PlaybackCheckpoint {
  return !!value && ['CONCEPT', 'VISUAL', 'LIVE_CODING'].includes(value.phase) &&
    [value.sentenceIndex, value.codeLineIndex, value.codeNarrationIndex, value.visualEventIndex]
      .every(index => Number.isInteger(index) && index >= 0 && index <= 100000);
}

export interface StudentProgressResponse {
  id: number;
  userId: number;
  lessonId: number;
  stepIndex: number;
  completed: boolean;
  checkpoint?: PlaybackCheckpoint | null;
  updatedAt: string;
}

export interface SaveProgressRequest {
  stepIndex: number;
  completed: boolean;
  checkpoint?: PlaybackCheckpoint | null;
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
