import { signal } from '@angular/core';

export type ClassroomPlaybackState =
  'idle' | 'teaching' | 'listening' | 'answering' | 'waiting-for-student' | 'paused';

import type { TeacherVoice } from '../../../core/services/teacher-voice';

/** One playback state and operation generation per classroom instance. */
export class ClassroomPlayback {
  readonly state = signal<ClassroomPlaybackState>('idle');
  readonly sentences = signal<string[]>([]);
  readonly sentenceIndex = signal(-1);
  readonly paused = signal(false);
  private generation = 0;
  private queueToken: object | null = null;
  get operationId(): number {
    return this.generation;
  }
  set operationId(value: number) {
    if (value !== this.generation) this.clearQueue();
    this.generation = value;
  }
  clearQueue(): void {
    this.queueToken = null;
  }
  resumeQueue(): void {
    /* TeacherVoice.resume() owns the queue. */
  }
  startAnswer(voice: TeacherVoice, valid: () => boolean, onStart: () => void) {
    this.clearQueue();
    this.sentences.set([]);
    this.sentenceIndex.set(-1);
    this.paused.set(false);
    const token = {};
    this.queueToken = token;
    const active = () => valid() && this.queueToken === token;
    let finished = false,
      failed = !voice.supported();
    const complete = () => {
      if (!active()) return;
      this.clearQueue();
      this.paused.set(false);
      this.state.set('waiting-for-student');
    };
    if (!failed)
      voice.startSentenceStream(
        (reason) => {
          if (!active()) return;
          if (reason !== 'completed') failed = true;
          if (finished) complete();
        },
        (index) => {
          if (!active()) return;
          this.sentenceIndex.set(index);
          onStart();
        },
      );
    const append = (sentence: string) => {
      if (!active() || finished || !sentence.trim()) return;
      this.sentences.update((items) => [...items, sentence]);
      if (!failed) voice.appendStreamSentence(sentence);
    };
    return {
      append,
      finish: (fallback: string[]) => {
        if (!active() || finished) return;
        if (!this.sentences().length) fallback.forEach(append);
        finished = true;
        if (failed) complete();
        else voice.finishSentenceStream();
      },
    };
  }
}
