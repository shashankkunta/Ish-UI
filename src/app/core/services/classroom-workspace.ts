import { environment } from '../../../environments/environment';

import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export type WorkspaceType =
  | 'CODE'
  | 'WHITEBOARD'
  | 'DIAGRAM'
  | 'SLIDES';

export interface LessonWorkspaceConfig {
  lessonId: number;
  workspaceType: WorkspaceType;
  studentCanEdit: boolean;
  configured: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class ClassroomWorkspaceService {

  private readonly http = inject(HttpClient);

  private readonly baseUrl =
    `${environment.apiUrl}/classroom/workspaces`;

  getWorkspace(
    lessonId: number
  ): Observable<LessonWorkspaceConfig> {
    return this.http.get<LessonWorkspaceConfig>(
      `${this.baseUrl}/${lessonId}`
    );
  }
}
