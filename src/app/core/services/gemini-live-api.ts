import { environment } from '../../../environments/environment';
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import {
  GeminiLiveSession
} from './gemini-live';

@Injectable({
  providedIn: 'root'
})
export class GeminiLiveApi {

  private readonly http = inject(HttpClient);

  createSession(): Observable<GeminiLiveSession> {
    return this.http.post<GeminiLiveSession>(
      `${environment.apiUrl}/ai/live/session`,
      {}
    );
  }
}