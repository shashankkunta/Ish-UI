import { environment } from '../../../environments/environment';

import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface CustomCourseLessonResponse {
  id: string;
  title: string;
  completed: boolean;
  classroomLessonId: number | null;
}

export type CourseLevel =
  | 'beginner'
  | 'intermediate'
  | 'advanced';

export interface CustomCourseModuleResponse {
  id: string;
  title: string;
  classroomChapterId: number | null;
  lessons: CustomCourseLessonResponse[];
}

export interface CustomCourseResponse {
  id: string;
  title: string;
  goal: string;
  topic: string;
  level: CourseLevel;
  durationWeeks: number;
  hoursPerDay: number;
  status: string;
  createdAt: string;
  classroomSubjectId: number | null;
  modules: CustomCourseModuleResponse[];
}

@Injectable({
  providedIn: 'root'
})
export class CourseApiService {
  private readonly http = inject(HttpClient);

  private readonly apiUrl =
    `${environment.apiUrl}/courses`;

  getMyCourses(): Observable<CustomCourseResponse[]> {
    return this.http.get<CustomCourseResponse[]>(
      `${this.apiUrl}/mine`
    );
  }

  getCourse(courseId: string): Observable<CustomCourseResponse> {
    return this.http.get<CustomCourseResponse>(
      `${this.apiUrl}/${courseId}`
    );
  }
}
