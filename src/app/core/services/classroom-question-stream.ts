import { AiRateLimit } from './ai-rate-limit';
import { Injectable, inject } from '@angular/core';
import { HttpXsrfTokenExtractor } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { Auth } from './auth';
import type { AskQuestionRequest, StudentQuestionResponse } from './student-question-api';

@Injectable({ providedIn: 'root' })
export class ClassroomQuestionStream {
  private readonly auth = inject(Auth);
  private readonly limits = inject(AiRateLimit);
  private readonly xsrf = inject(HttpXsrfTokenExtractor);

  async run(lessonId: number, request: AskQuestionRequest, signal: AbortSignal,
            onDelta: (text: string) => void, onSentence?: (text: string) => void): Promise<StudentQuestionResponse> {
    const generation = this.auth.getSessionGeneration();
    const generationId = crypto.randomUUID();
    const headers = new Headers({ 'Content-Type': 'application/json', Accept: 'text/event-stream' });
    const cookie = this.auth.cookieAuthenticationEnabled;
    if (cookie) {
      const csrf = this.xsrf.getToken();
      if (!csrf) throw new Error('Missing CSRF token');
      headers.set('X-XSRF-TOKEN', csrf);
    } else {
      const token = this.auth.getAccessToken();
      if (!token) throw new Error('Authentication required');
      headers.set('Authorization', `Bearer ${token}`);
    }
    const url = `${environment.apiUrl}/lessons/${lessonId}/questions/stream`;
    const credentials = cookie ? 'include' : 'same-origin';
    let completed: StudentQuestionResponse | undefined;
    let sequence = 0;
    let sentenceIndex = 0;
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    const decoder = new TextDecoder();
    let buffer = '', name = '', data = '', total = 0;
    const line = (value: string): void => {
      if (value === '') {
        if (data) {
          const event = JSON.parse(data) as { type: string; generationId: string; sequence: number; payload: unknown };
          if (signal.aborted || !this.auth.isCurrentSession(generation) || event.generationId !== generationId || event.type !== name || event.sequence !== ++sequence) throw new Error('Invalid classroom stream');
          if (event.type === 'answer.delta') {
            const text = (event.payload as { text?: unknown })?.text;
            if (typeof text !== 'string' || (total += text.length) > 200000) throw new Error('Invalid answer delta');
            onDelta(text);
          } else if (event.type === 'sentence.ready') {
            const sentence = event.payload as { sentenceIndex: number; text: string };
            if (!sentence || sentence.sentenceIndex !== sentenceIndex++ || typeof sentence.text !== 'string') throw new Error('Invalid narration sentence');
            onSentence?.(sentence.text);
          } else if (event.type === 'stream.completed') {
            const saved = event.payload as StudentQuestionResponse;
            if (!saved || saved.lessonId !== lessonId || saved.stepIndex !== request.stepIndex || typeof saved.answer !== 'string') throw new Error('Invalid saved answer');
            completed = saved;
          } else if (!['stream.started', 'sentence.ready'].includes(event.type)) {
            throw new Error('Classroom generation interrupted');
          }
        }
        name = ''; data = ''; return;
      }
      if (value.startsWith('event:')) name = value.slice(6).trim();
      if (value.startsWith('data:')) data += (data ? '\n' : '') + value.slice(5).replace(/^ /, '');
      if (data.length > 2000000) throw new Error('SSE event too large');
    };
    try {
      const response = await fetch(url, { method: 'POST', headers, credentials, signal,
        body: JSON.stringify({ ...request, generationId }), cache: 'no-store', redirect: 'error' });
      this.limits.checkResponse(response, 'chat', generation);
      if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
        await response.body?.cancel();
        throw new Error(`Classroom stream failed (${response.status})`);
      }
      reader = response.body.getReader();
      while (!completed) {
        const chunk = await reader.read();
        buffer += decoder.decode(chunk.value, { stream: !chunk.done });
        let index: number;
        while (!completed && (index = buffer.indexOf('\n')) >= 0) {
          line(buffer.slice(0, index).replace(/\r$/, ''));
          buffer = buffer.slice(index + 1);
        }
        if (buffer.length > 2000000) throw new Error('SSE line too large');
        if (chunk.done) break;
      }
      if (!completed) throw new Error('Classroom stream disconnected; check question history before retrying');
      return completed;
    } finally {
      if (reader) { await reader.cancel().catch(() => {}); reader.releaseLock(); }
      if (!completed && this.auth.isCurrentSession(generation)) {
        void fetch(`${url}/${generationId}`, { method: 'DELETE', headers, credentials, redirect: 'error' }).catch(() => {});
      }
    }
  }
}
