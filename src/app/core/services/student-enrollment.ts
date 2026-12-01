import { environment } from '../../../environments/environment';

import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

export interface EnrollmentResponse {
  subjectId: number;
  status: 'ACTIVE' | 'DROPPED';
}

@Injectable({
  providedIn: 'root'
})
export class StudentEnrollmentService {

  private readonly http = inject(HttpClient);

  private readonly apiUrl =
    `${environment.apiUrl}/enrollments`;

  getMySubjectIds(): Promise<number[]> {
    return firstValueFrom(
      this.http.get<number[]>(this.apiUrl)
    );
  }

  enroll(subjectId: number): Promise<EnrollmentResponse> {
    return firstValueFrom(
      this.http.post<EnrollmentResponse>(
        `${this.apiUrl}/${subjectId}`,
        {}
      )
    );
  }

  async drop(subjectId: number): Promise<void> {
    await firstValueFrom(
      this.http.delete<void>(
        `${this.apiUrl}/${subjectId}`
      )
    );
  }
}
