import { environment } from '../../../environments/environment';

import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

export type MaterialKind =
  | 'CHAPTER'
  | 'PAGES'
  | 'NOTES';

export type LearningGoal =
  | 'UNDERSTAND'
  | 'EXAM'
  | 'REVISE';

export type ExtractionStatus =
  | 'TEXT_EXTRACTED'
  | 'OCR_REQUIRED';

export interface StudyMaterialRequest {
  files: File[];
  courseName: string;
  materialKind: MaterialKind;
  learningGoal: LearningGoal;
}


export interface ConfirmedStudyMaterialCourse {
  id: string;
  title: string;
  goal: string;
  topic: string;
  level: string;
  durationWeeks: number;
  hoursPerDay: number;
  status: string;
  createdAt: string;
  modules: {
    id: string;
    title: string;
    lessons: {
      id: string;
      title: string;
      completed: boolean;
      classroomLessonId: number | null;
    }[];
  }[];
}


export interface StudyMaterialResponse {
  materialId: number;
  status: 'TEXT_EXTRACTED' | 'OCR_REQUIRED';
  fileName: string;
  pageCount: number;
  extractedPageCount: number;
  ocrRequiredPageCount: number;
  message: string;
}

export interface StudyMaterialSummary {
  materialId: number;
  courseId: number | null;
  courseName: string;
  materialKind: 'CHAPTER' | 'PAGES' | 'NOTES';
  learningGoal: 'UNDERSTAND' | 'EXAM' | 'REVISE';
  originalFileName: string;
  pageCount: number;
  status: string;
  createdAt: string;
}

export interface StudyMaterialPage {
  pageId: number;
  pageNumber: number;
  status: string;
  extractedText: string | null;
}

export interface StudyMaterialDetails {
  material: StudyMaterialSummary;
  pages: StudyMaterialPage[];
}


export interface StudyMaterialLimits {
  maxPages: number;
  maxPdfBytes: number;
  maxImageBytes: number;
}


export interface StudyMaterialCoursePreview {
  materialId: number;
  title: string;
  goal: string;
  topic: string;
  level: 'beginner' | 'intermediate' | 'advanced';
  durationWeeks: number;
  hoursPerDay: number;
  modules: StudyMaterialPreviewModule[];
}

export interface StudyMaterialPreviewModule {
  title: string;
  lessons: StudyMaterialPreviewLesson[];
}

export interface StudyMaterialPreviewLesson {
  title: string;
  description: string;
  sourcePages: number[];
}


@Injectable({
  providedIn: 'root'
})
export class StudyMaterialService {

  private readonly http = inject(HttpClient);

  private readonly apiUrl =
    `${environment.apiUrl}/study-materials`;

  readonly maxPages = 50;
  readonly maxPdfBytes = 20 * 1024 * 1024;
  readonly maxImageBytes = 15 * 1024 * 1024;

  private readonly uploadingState = signal(false);
  readonly uploading = this.uploadingState.asReadonly();

  private readonly errorState = signal<string | null>(null);
  readonly error = this.errorState.asReadonly();

  private readonly resultState =
    signal<StudyMaterialResponse | null>(null);

  readonly result = this.resultState.asReadonly();

  async getLimits(): Promise<StudyMaterialLimits> {
    return firstValueFrom(
      this.http.get<StudyMaterialLimits>(
        `${this.apiUrl}/limits`
      )
    );
  }

  async extract(
    request: StudyMaterialRequest
  ): Promise<StudyMaterialResponse> {

    if (this.uploadingState()) {
      throw new Error('An upload is already in progress.');
    }

    if (!request.files.length) {
      throw new Error('Select study material to upload.');
    }

    if (!request.courseName.trim()) {
      throw new Error('Enter a course or chapter name.');
    }

    const formData = new FormData();

    for (const file of request.files) {
      formData.append('files', file, file.name);
    }

    formData.append(
      'courseName',
      request.courseName.trim()
    );

    formData.append(
      'materialKind',
      request.materialKind
    );

    formData.append(
      'learningGoal',
      request.learningGoal
    );

    this.uploadingState.set(true);
    this.errorState.set(null);
    this.resultState.set(null);

    try {

      const response = await firstValueFrom(
        this.http.post<StudyMaterialResponse>(
          `${this.apiUrl}/extract`,
          formData
        )
      );

      this.resultState.set(response);
      return response;

    } catch (error) {

      const message = this.getErrorMessage(error);
      this.errorState.set(message);
      throw new Error(message);

    } finally {
      this.uploadingState.set(false);
    }
  }

  clearResult(): void {
    this.resultState.set(null);
    this.errorState.set(null);
  }

  private getErrorMessage(error: unknown): string {

    if (error instanceof HttpErrorResponse) {

      if (error.status === 413) {
        return 'Upload is too large. Reduce the file size.';
      }

      if (error.status === 401) {
        return 'Your session has expired. Please sign in again.';
      }

      if (error.status === 403) {
        return 'You do not have permission to upload material.';
      }

      if (typeof error.error === 'string' && error.error.trim()) {
        return error.error;
      }

      if (
        error.error &&
        typeof error.error.message === 'string'
      ) {
        return error.error.message;
      }

      return 'Unable to process study material. Please try again.';
    }

    return error instanceof Error
      ? error.message
      : 'An unexpected error occurred.';
  }


async getMyMaterials(): Promise<StudyMaterialSummary[]> {

  return firstValueFrom(
    this.http.get<StudyMaterialSummary[]>(
      `${this.apiUrl}/mine`
    )
  );
}

async getMaterial(
  materialId: number
): Promise<StudyMaterialDetails> {

  return firstValueFrom(
    this.http.get<StudyMaterialDetails>(
      `${this.apiUrl}/${materialId}`
    )
  );
}


async generatePreview(
  materialId: number
): Promise<StudyMaterialCoursePreview> {

  return firstValueFrom(
    this.http.post<StudyMaterialCoursePreview>(
      `${this.apiUrl}/${materialId}/generate-preview`,
      {}
    )
  );
}


async confirmCourse(
  materialId: number,
  preview: StudyMaterialCoursePreview
): Promise<ConfirmedStudyMaterialCourse> {

  return firstValueFrom(
    this.http.post<ConfirmedStudyMaterialCourse>(
      `${this.apiUrl}/${materialId}/confirm-course`,
      { preview }
    )
  );
}



}
