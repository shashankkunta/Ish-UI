import { ClassroomEventStream } from './classroom-event-stream';
import { filter, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import {
  LessonGenerationStatusResponse
} from '../models/lesson-generation';

@Injectable({
  providedIn: 'root'
})
export class LessonGenerationApiService {

  private readonly http = inject(HttpClient);
  private readonly stream = inject(ClassroomEventStream);

  watchGeneration(lessonId: number): Observable<LessonGenerationStatusResponse> {
    return this.stream.open(`/lessons/${lessonId}/generation/stream`, 'GET').pipe(
      filter(event => event.name === 'generation.status'),
      map(event => event.data as LessonGenerationStatusResponse)
    );
  }

  private readonly baseUrl =
    `${environment.apiUrl}/lessons`;

  startGeneration(
    lessonId: number
  ): Observable<LessonGenerationStatusResponse> {

    return this.http.post<LessonGenerationStatusResponse>(
      `${this.baseUrl}/${lessonId}/generation/start`,
      null
    );
  }

  getGenerationStatus(
    lessonId: number
  ): Observable<LessonGenerationStatusResponse> {

    return this.http.get<LessonGenerationStatusResponse>(
      `${this.baseUrl}/${lessonId}/generation/status`
    );
  }

  retryGeneration(
    lessonId: number
  ): Observable<LessonGenerationStatusResponse> {

    return this.http.post<LessonGenerationStatusResponse>(
      `${this.baseUrl}/${lessonId}/generation/retry`,
      null
    );
  }
}
