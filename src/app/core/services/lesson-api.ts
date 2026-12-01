import { environment } from '../../../environments/environment';
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import type {
  LessonVisualSpec
} from '../../features/ai-classroom/lesson-visual/lesson-visual';

// ============================================
// LESSON RESPONSE
// ============================================

export interface LessonResponse {
  id: number;
  chapterId: number;
  title: string;
  description: string | null;
  lessonOrder: number;
  estimatedMinutes: number;
  createdAt: string;
}

// ============================================
// VISUAL RESPONSE CONTRACT
// ============================================

export type LessonVisualResponse =
  | LessonVisualSpec
  | string
  | null;

// ============================================
// LESSON STEP RESPONSE
// ============================================

export interface LessonStepResponse {
  id: number;
  lessonId: number;
  stepOrder: number;
  title: string;
  explanation: string;
  example: string | null;

  // Supports:
  //
  // 1. Oracle CLOB returned as a JSON string.
  // 2. Structured visual object from Spring Boot.
  // 3. Null when no visual is available.
  //
  // LessonService handles parsing and validation.

  visualSpec: LessonVisualResponse;

  createdAt: string;
}

// ============================================
// LESSON API SERVICE
// ============================================

@Injectable({
  providedIn: 'root'
})
export class LessonApiService {

  private readonly http = inject(HttpClient);

  private readonly apiUrl =
    `${environment.apiUrl}/lessons`;

  // ============================================
  // GET ALL LESSONS
  // ============================================

  getAllLessons(): Observable<LessonResponse[]> {

    return this.http.get<LessonResponse[]>(
      this.apiUrl
    );
  }

  // ============================================
  // GET LESSONS BY CHAPTER
  // ============================================

  getLessonsByChapter(
    chapterId: number
  ): Observable<LessonResponse[]> {

    return this.http.get<LessonResponse[]>(
      `${this.apiUrl}/chapter/${chapterId}`
    );
  }

  // ============================================
  // GET PUBLISHED CLASSROOM STEPS
  // ============================================

  getLessonSteps(
    lessonId: number
  ): Observable<LessonStepResponse[]> {

    return this.http.get<LessonStepResponse[]>(
      `${this.apiUrl}/${lessonId}/steps`
    );
  }

  // ============================================
  // LEGACY LESSON GENERATION
  // ============================================

  // Retained for backward compatibility.
  //
  // The AI classroom should use its existing
  // background ClassroomPreparation workflow
  // instead of calling this endpoint directly.

  generateLessonSteps(
    lessonId: number
  ): Observable<LessonStepResponse[]> {

    return this.http.post<LessonStepResponse[]>(
      `${this.apiUrl}/${lessonId}/steps/generate`,
      {}
    );
  }
}