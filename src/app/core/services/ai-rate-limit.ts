import { Injectable, inject, signal } from '@angular/core';
import { Auth } from './auth';

export type AiLimitBucket = 'chat' | 'teaching' | 'generation' | 'tts' | 'live';
export function aiLimitBucket(url: string): AiLimitBucket | null {
  const path = url.split('?')[0];
  if (/\/api\/ai\/tts$/.test(path)) return 'tts';
  if (/\/api\/ai\/live\/session$/.test(path)) return 'live';
  if (/\/api\/lessons\/[^/]+\/teaching\/stream$/.test(path)) return 'teaching';
  if (/\/api\/(?:ish\/(?:chat|ask\/chat|ask\/messages(?:\/stream)?|classroom\/[^/]+\/chat)|lessons\/[^/]+\/questions(?:\/stream|\/live)?|chapter-learning\/chapters\/[^/]+\/questions|ai\/test)$/.test(path)) return 'chat';
  if (/\/api\/(?:learning-paths|courses|exams|lessons|study-materials)\//.test(path)) return 'generation';
  return null;
}
export class AiRateLimitError extends Error {
  constructor() { super('AI request limit reached. Please wait before retrying.'); }
}
@Injectable({providedIn: 'root'})
export class AiRateLimit {
  private readonly auth = inject(Auth);
  private readonly deadlines = signal<Partial<Record<AiLimitBucket, number>>>({});
  private readonly now = signal(Date.now());
  private session = -1;
  private timer: ReturnType<typeof setInterval> | undefined;
  remaining(bucket: AiLimitBucket): number {
    const deadlines = this.deadlines();
    const now = this.now();
    if (this.session !== this.auth.getSessionGeneration()) return 0;
    return Math.max(0, Math.ceil(((deadlines[bucket] ?? 0) - now) / 1000));
  }
  record(bucket: AiLimitBucket, header: string | null, generation: number): void {
    if (generation !== this.auth.getSessionGeneration()) return;
    if (this.session !== generation) { this.deadlines.set({}); this.session = generation; }
    const now = Date.now();
    const seconds = header && /^\d+$/.test(header.trim()) ? Number(header) : header ? (Date.parse(header) - now) / 1000 : 5;
    const deadline = now + 1000 * (Number.isFinite(seconds) ? Math.max(1, seconds) : 5);
    this.now.set(now);
    this.deadlines.update(old => ({...old, [bucket]: Math.max(old[bucket] ?? 0, deadline)}));
    if (this.timer === undefined) this.timer = setInterval(() => {
      const current = Date.now(); this.now.set(current);
      if (this.session !== this.auth.getSessionGeneration() || Object.values(this.deadlines()).every(d => d <= current)) {
        clearInterval(this.timer); this.timer = undefined; this.deadlines.set({});
      }
    }, 250);
  }
  checkResponse(response: Response, bucket: AiLimitBucket, generation: number): void {
    if (response.status !== 429) return;
    this.record(bucket, response.headers.get('Retry-After'), generation);
    void response.body?.cancel().catch(() => undefined);
    throw new AiRateLimitError();
  }
}
