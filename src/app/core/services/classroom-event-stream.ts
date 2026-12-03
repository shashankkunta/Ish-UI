import { AiRateLimit, aiLimitBucket } from './ai-rate-limit';
import { Injectable, inject } from '@angular/core';
import { HttpXsrfTokenExtractor } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Auth } from './auth';
import { environment } from '../../../environments/environment';

export interface ClassroomEvent { name: string; data: unknown; }

@Injectable({ providedIn: 'root' })
export class ClassroomEventStream {
  private readonly auth = inject(Auth);
  private readonly limits = inject(AiRateLimit);
  private readonly xsrf = inject(HttpXsrfTokenExtractor);

  open(path: string, method: 'GET' | 'POST'): Observable<ClassroomEvent> {
    return new Observable(subscriber => {
      const controller = new AbortController();
      const generation = this.auth.getSessionGeneration();
      const run = async (): Promise<void> => {
        const headers = new Headers({ Accept: 'text/event-stream' });
        const cookie = this.auth.cookieAuthenticationEnabled;
        if (cookie && method === 'POST') {
          const token = this.xsrf.getToken();
          if (!token) throw new Error('Missing CSRF token');
          headers.set('X-XSRF-TOKEN', token);
        } else if (!cookie) {
          const token = this.auth.getAccessToken();
          if (!token) throw new Error('Authentication required');
          headers.set('Authorization', `Bearer ${token}`);
        }
        const response = await fetch(`${environment.apiUrl}${path}`, {
          method, headers, credentials: cookie ? 'include' : 'same-origin',
          signal: controller.signal, redirect: 'error', cache: 'no-store'
        });
        const bucket = aiLimitBucket(`${environment.apiUrl}${path}`);
        if (bucket) this.limits.checkResponse(response, bucket, generation);
      if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
          await response.body?.cancel();
          throw new Error(`Classroom stream failed (${response.status})`);
        }
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '', name = '', data = '';
        try {
          while (!subscriber.closed) {
            const chunk = await reader.read();
            if (!this.auth.isCurrentSession(generation)) throw new Error('Session changed');
            buffer += decoder.decode(chunk.value, { stream: !chunk.done });
            let index: number;
            while (!subscriber.closed && (index = buffer.indexOf('\n')) >= 0) {
              const line = buffer.slice(0, index).replace(/\r$/, '');
              buffer = buffer.slice(index + 1);
              if (!line) {
                if (data) subscriber.next({ name, data: JSON.parse(data) });
                name = ''; data = '';
              } else if (line.startsWith('event:')) name = line.slice(6).trim();
              else if (line.startsWith('data:')) data += (data ? '\n' : '') + line.slice(5).replace(/^ /, '');
              if (data.length > 2000000) throw new Error('SSE event too large');
            }
            if (buffer.length > 2000000) throw new Error('SSE line too large');
            if (chunk.done) break;
          }
          subscriber.complete();
        } finally {
          await reader.cancel().catch(() => {});
          reader.releaseLock();
        }
      };
      void run().catch(error => { if (!subscriber.closed) subscriber.error(error); });
      return () => controller.abort();
    });
  }
}
