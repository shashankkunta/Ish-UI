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

    return this.http.post<LessonTheoryResponse>(
      `${this.buildTheoryUrl(lessonId, stepId)}/generate`,
      {}
    );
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
