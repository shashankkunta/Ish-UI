import { AiRateLimit } from './ai-rate-limit';
import { Injectable, inject } from '@angular/core';
import { HttpXsrfTokenExtractor } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { Auth } from './auth';
import { AskIshChatRequest, AskIshChatResponse } from '../models/ask-ish.model';

export interface IshStreamEvent {
  type: 'started' | 'delta' | 'heartbeat' | 'completed' | 'stopped' | 'failed' | 'error';
  requestId: string;
  text?: string;
  response?: AskIshChatResponse;
  error?: string;
}

@Injectable({providedIn: 'root'})
export class AskIshStream {
  private readonly auth = inject(Auth);
  private readonly limits = inject(AiRateLimit);
  private readonly xsrf = inject(HttpXsrfTokenExtractor);

  async stream(request: AskIshChatRequest, signal: AbortSignal,
               onEvent: (event: IshStreamEvent) => void): Promise<void> {
    const generation = this.auth.getSessionGeneration();
    const headers = new Headers({'Content-Type':'application/json', Accept:'text/event-stream'});
    const cookie = this.auth.cookieAuthenticationEnabled;
    const token = cookie ? null : this.auth.getAccessToken();
    if (cookie) {
      const csrf = this.xsrf.getToken();
      if (!csrf) throw new Error('Missing CSRF token. Reload the application.');
      headers.set('X-XSRF-TOKEN', csrf);
    } else {
      if (!token) throw new Error('Authentication required');
      headers.set('Authorization', `Bearer ${token}`);
    }
    const response = await fetch(`${environment.apiUrl}/ish/ask/messages/stream`, {
      method:'POST', headers, credentials: cookie ? 'include' : 'same-origin',
      body:JSON.stringify(request), signal, cache:'no-store', redirect:'error'
    });
    this.limits.checkResponse(response, 'chat', generation);
      if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
      await response.body?.cancel();
      throw new Error(`Streaming request failed (${response.status})`);
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '', name = '', data: string[] = [], terminal = false;
    const line = (value: string) => {
      if (value === '') {
        if (data.length) {
          const event = JSON.parse(data.join('\n')) as IshStreamEvent;
          if (event.requestId !== request.requestId || event.type !== name || !this.auth.isCurrentSession(generation) || signal.aborted) throw new Error('Invalid or stale stream');
          if (event.type === 'error') throw new Error(event.error || 'Stream failed');
          if (!['started','delta','heartbeat','completed','stopped','failed'].includes(event.type)) throw new Error('Unknown stream event');
          onEvent(event);
          terminal = ['completed','stopped','failed'].includes(event.type);
        }
        name = ''; data = []; return;
      }
      if (value.startsWith('event:')) name = value.slice(6).trim();
      if (value.startsWith('data:')) data.push(value.slice(5).replace(/^ /,''));
    };
    try {
      while (!terminal) {
        const chunk = await reader.read();
        buffer += decoder.decode(chunk.value, {stream: !chunk.done});
        let index: number;
        while (!terminal && (index = buffer.indexOf('\n')) >= 0) {
          line(buffer.slice(0,index).replace(/\r$/, '')); buffer = buffer.slice(index+1);
        }
        if (buffer.length + data.reduce((n,s)=>n+s.length,0) > 2_000_000) throw new Error('SSE event too large');
        if (chunk.done) break;
      }
      if (!terminal) throw new Error('Stream interrupted. Refresh conversation history.');
    } finally { await reader.cancel().catch(()=>{}); reader.releaseLock(); }
  }
}
