import { environment } from '../../../environments/environment';

import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface ChapterResponse {
  id: number;
  subjectId: number;
  title: string;
  description: string | null;
  chapterOrder: number;
  createdAt: string;
}

@Injectable({
  providedIn: 'root'
})
export class ChapterService {

  private readonly http = inject(HttpClient);

  private readonly apiUrl =
    `${environment.apiUrl}/chapters`;

  getAllChapters(): Observable<ChapterResponse[]> {
    return this.http.get<ChapterResponse[]>(this.apiUrl);
  }

  getChaptersBySubject(
    subjectId: number
  ): Observable<ChapterResponse[]> {
    return this.http.get<ChapterResponse[]>(
      `${this.apiUrl}/subject/${subjectId}`
    );
  }
}
