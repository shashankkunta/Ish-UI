import { ClassroomEventStream } from './classroom-event-stream';
import { environment } from '../../../environments/environment';

import { Injectable, inject } from '@angular/core';

import {
  HttpClient,
  HttpErrorResponse
} from '@angular/common/http';

import {
  Observable,
  catchError,
  throwError
} from 'rxjs';

import type {
  LessonTheoryResponse
} from '../models/lesson-theory';

@Injectable({
  providedIn: 'root'
})
export class LessonTheoryApiService {

  private readonly http = inject(HttpClient);
  private readonly stream = inject(ClassroomEventStream);

  private readonly apiUrl =
    `${environment.apiUrl}/lessons`;

  /**
   * Retrieves previously generated detailed theory.
   *
   * Does not trigger AI generation.
   */
  getDetailedTheory(
    lessonId: number,
    stepId: number
  ): Observable<LessonTheoryResponse> {

    return this.http.get<LessonTheoryResponse>(
      this.buildTheoryUrl(lessonId, stepId)
    );
  }

  /**
   * Generates detailed theory when missing or outdated.
   *
   * The backend returns cached content when available.
   */
  generateDetailedTheory(
    lessonId: number,
    stepId: number
  ): Observable<LessonTheoryResponse> {

    return new Observable<LessonTheoryResponse>(subscriber => {
      let result: LessonTheoryResponse | undefined;
      const subscription = this.stream.open(
        `/lessons/${lessonId}/steps/${stepId}/detailed-theory/generate/stream`, 'POST'
      ).subscribe({
        next: event => {
          if (event.name === 'theory.ready') {
            const value = event.data as LessonTheoryResponse;
            if (value?.lessonId !== lessonId || value.stepId !== stepId || !value.content) {
              subscriber.error(new Error('Invalid theory response')); return;
            }
            result = value;
          } else if (event.name === 'stream.completed') {
            if (!result) { subscriber.error(new Error('Missing theory result')); return; }
            subscriber.next(result); subscriber.complete();
          } else if (event.name === 'stream.error') subscriber.error(new Error('Theory generation interrupted'));
        },
        error: error => subscriber.error(error),
        complete: () => { if (!subscriber.closed) subscriber.error(new Error('Theory stream disconnected')); }
      });
      return () => subscription.unsubscribe();
    });
  }

  /**
   * Retrieves existing theory first.
   *
   * Generates theory only when the GET endpoint
   * returns HTTP 404.
   *
   * Other errors are propagated to the caller.
   */
  getOrGenerateDetailedTheory(
    lessonId: number,
    stepId: number
  ): Observable<LessonTheoryResponse> {

    return this.getDetailedTheory(
      lessonId,
      stepId
    ).pipe(

      catchError((error: HttpErrorResponse) => {

        if (error.status === 404) {

          return this.generateDetailedTheory(
            lessonId,
            stepId
          );
        }

        return throwError(() => error);
      })
    );
  }

  private buildTheoryUrl(
    lessonId: number,
    stepId: number
  ): string {

    return `${this.apiUrl}/${lessonId}/steps/${stepId}/detailed-theory`;
  }
}
