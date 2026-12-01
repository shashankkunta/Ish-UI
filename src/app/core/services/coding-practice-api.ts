import { environment } from '../../../environments/environment';
import {
  Injectable,
  inject
} from '@angular/core';

import {
  HttpClient,
  HttpParams
} from '@angular/common/http';

import {
  firstValueFrom
} from 'rxjs';

import type {

  GenerateCodingExerciseRequest,

  CodingPracticeExerciseResponse,

  CodingPracticeExercisePageResponse,

  CodingPracticeHistoryOptions

} from '../models/coding-practice';

@Injectable({
  providedIn: 'root'
})
export class CodingPracticeApiService {

  private readonly http =
    inject(HttpClient);

  private readonly apiUrl =
    environment.apiUrl;

  // ==========================================
  // GENERATE CODING EXERCISE
  // ==========================================

  generateExercise(

    lessonId: number,

    stepId: number,

    request: GenerateCodingExerciseRequest

  ): Promise<CodingPracticeExerciseResponse> {

    const url =

      `${this.apiUrl}/lessons/${lessonId}`

      + `/steps/${stepId}`

      + `/coding-practice/generate`;

    return firstValueFrom(

      this.http.post<CodingPracticeExerciseResponse>(

        url,

        request

      )

    );

  }

  // ==========================================
  // GET EXISTING CODING EXERCISE
  // ==========================================

  getExercise(

    exerciseId: number

  ): Promise<CodingPracticeExerciseResponse> {

    const url =

      `${this.apiUrl}/coding-practice`

      + `/exercises/${exerciseId}`;

    return firstValueFrom(

      this.http.get<CodingPracticeExerciseResponse>(

        url

      )

    );

  }

  // ==========================================
  // GET EXERCISE HISTORY
  // ==========================================

  getExerciseHistory(

    lessonId: number,

    stepId: number,

    options: CodingPracticeHistoryOptions = {}

  ): Promise<CodingPracticeExercisePageResponse> {

    const url =

      `${this.apiUrl}/lessons/${lessonId}`

      + `/steps/${stepId}`

      + `/coding-practice/exercises`;

    let params = new HttpParams()

      .set('page', options.page ?? 0)

      .set('size', options.size ?? 10);

    if (options.language) {

      params = params.set(

        'language',

        options.language

      );

    }

    return firstValueFrom(

      this.http.get<CodingPracticeExercisePageResponse>(

        url,

        {
          params
        }

      )

    );

  }

}