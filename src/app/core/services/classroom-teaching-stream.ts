import { AiRateLimit } from './ai-rate-limit';
import { Injectable, inject } from '@angular/core';
import { HttpXsrfTokenExtractor } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { Auth } from './auth';
export interface TeachingSentence {
  sentenceIndex: number;
  text: string;
  phase: 'CONCEPT' | 'EXAMPLE';
  whiteboardActions?: unknown;
}

@Injectable({ providedIn: 'root' })
export class ClassroomTeachingStream {
  private readonly auth = inject(Auth);
  private readonly limits = inject(AiRateLimit);
  private readonly xsrf = inject(HttpXsrfTokenExtractor);

  async run(
    lessonId: number,
    stepIndex: number,
    signal: AbortSignal,
    onSentence: (sentence: TeachingSentence) => void,
  ): Promise<void> {
    const generation = this.auth.getSessionGeneration();
    const generationId = crypto.randomUUID();
    const headers = new Headers({
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    });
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
    const url = `${environment.apiUrl}/lessons/${lessonId}/teaching/stream`;
    const credentials = cookie ? 'include' : 'same-origin';
    const startedAt = performance.now();
    const trace = (stage: string, details: object = {}) =>
      console.info('[Ish SSE]', stage, {
        generationId,
        lessonId,
        stepIndex,
        elapsedMs: Math.round(performance.now() - startedAt),
        ...details,
      });
    trace('request');
    let completed = false;
    let sequence = 0;
    let sentenceIndex = 0;
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    const decoder = new TextDecoder();
    let buffer = '',
      name = '',
      data = '',
      total = 0;
    const line = (value: string): void => {
      if (value === '') {
        if (data) {
          const event = JSON.parse(data) as {
            type: string;
            generationId: string;
            sequence: number;
            payload: unknown;
          };
          if (
            signal.aborted ||
            !this.auth.isCurrentSession(generation) ||
            event.generationId !== generationId ||
            event.type !== name ||
            event.sequence !== ++sequence
          )
            throw new Error('Invalid classroom stream');
          trace('event', { type: event.type, sequence: event.sequence });
          if (event.type === 'answer.delta') {
            const text = (event.payload as { text?: unknown })?.text;
            if (typeof text !== 'string' || (total += text.length) > 200000)
              throw new Error('Invalid answer delta');
          } else if (event.type === 'sentence.ready') {
            const sentence = event.payload as TeachingSentence;
            if (
              !sentence ||
              sentence.sentenceIndex !== sentenceIndex++ ||
              typeof sentence.text !== 'string' ||
              !['CONCEPT', 'EXAMPLE'].includes(sentence.phase)
            )
              throw new Error('Invalid narration sentence');
            trace('sentence received', {
              index: sentence.sentenceIndex,
              phase: sentence.phase,
              characters: sentence.text.length,
            });
            onSentence(sentence);
          } else if (event.type === 'stream.completed') {
            const saved = event.payload as {
              lessonId: number;
              stepIndex: number;
              sentenceCount: number;
            };
            if (
              !saved ||
              saved.lessonId !== lessonId ||
              saved.stepIndex !== stepIndex ||
              saved.sentenceCount !== sentenceIndex
            )
              throw new Error('Invalid saved answer');
            completed = true;
          } else if (!['stream.started', 'teaching.phase'].includes(event.type)) {
            throw new Error('Classroom generation interrupted');
          }
        }
        name = '';
        data = '';
        return;
      }
      if (value.startsWith('event:')) name = value.slice(6).trim();
      if (value.startsWith('data:')) data += (data ? '\n' : '') + value.slice(5).replace(/^ /, '');
      if (data.length > 2000000) throw new Error('SSE event too large');
    };
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers,
        credentials,
        signal,
        body: JSON.stringify({ stepIndex, generationId }),
        cache: 'no-store',
        redirect: 'error',
      });
      trace('response', {
        status: response.status,
        contentType: response.headers.get('content-type'),
      });
      this.limits.checkResponse(response, 'teaching', generation);
      if (
        !response.ok ||
        !response.body ||
        !response.headers.get('content-type')?.includes('text/event-stream')
      ) {
        await response.body?.cancel();
        throw new Error(`Classroom stream failed (${response.status})`);
      }
      reader = response.body.getReader();
      while (!completed) {
        const chunk = await reader.read();
        trace('network chunk', { bytes: chunk.value?.byteLength ?? 0, done: chunk.done });
        buffer += decoder.decode(chunk.value, { stream: !chunk.done });
        let index: number;
        while (!completed && (index = buffer.indexOf('\n')) >= 0) {
          line(buffer.slice(0, index).replace(/\r$/, ''));
          buffer = buffer.slice(index + 1);
        }
        if (buffer.length > 2000000) throw new Error('SSE line too large');
        if (chunk.done) break;
      }
      if (!completed) throw new Error('Teaching stream disconnected');
      return;
    } catch (error) {
      if (!signal.aborted) console.error('[Ish SSE] stream failed', { generationId, error });
      throw error;
    } finally {
      if (reader) {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
      }
      if (!completed && this.auth.isCurrentSession(generation)) {
        void fetch(`${url}/${generationId}`, {
          method: 'DELETE',
          headers,
          credentials,
          redirect: 'error',
        }).catch(() => {});
      }
    }
  }
}
