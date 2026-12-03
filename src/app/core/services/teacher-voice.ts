import {
  Injectable,
  NgZone,
  OnDestroy,
  inject,
  signal
} from '@angular/core';

import { KokoroTtsApiService } from './kokoro-tts-api';

export type SentenceStartCallback = (
  sentenceIndex: number
) => void;

export type SpeechCompletionReason =
  | 'completed'
  | 'error'
  | 'cancelled';

export type SpeechCompletionCallback = (
  reason: SpeechCompletionReason
) => void;

@Injectable({
  providedIn: 'root'
})
export class TeacherVoice implements OnDestroy {

  private readonly zone = inject(NgZone);
  private readonly ttsApi = inject(KokoroTtsApiService);

  private readonly synth =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window
      ? window.speechSynthesis
      : null;

  readonly supported = signal(
    typeof Audio !== 'undefined' ||
    this.synth !== null
  );

  readonly speaking = signal(false);
  readonly preparingAudio = signal(false);
  readonly paused = signal(false);

  readonly currentWordIndex = signal(-1);
  readonly currentSentenceIndex = signal(-1);

  readonly voices = signal<SpeechSynthesisVoice[]>([]);
  readonly selectedVoiceName = signal('af_heart');

readonly speechRate = signal(1.0);

  private sentences: string[] = [];
  private streamOpen = false;
  private pendingPlay: string | null = null;

  startSentenceStream(onComplete: SpeechCompletionCallback, onSentenceStart: SentenceStartCallback): void {
    this.stop();
    this.streamOpen = true;
    this.onComplete = onComplete;
    this.onSentenceStart = onSentenceStart;
    this.speaking.set(true);
  }

  appendStreamSentence(text: string): void {
    if (!this.streamOpen || !text.trim()) return;
    this.sentences.push(text.trim());
    this.prefetch(this.sentenceIndex);
    this.prefetch(this.sentenceIndex + 1);
    if (!this.audioUrl && !this.paused()) void this.playSentence(this.generation);
  }

  finishSentenceStream(): void {
    if (!this.streamOpen) return;
    this.streamOpen = false;
    if (this.sentenceIndex >= this.sentences.length) this.finish('completed');
  }
  private sentenceIndex = 0;
  private generation = 0;
  private playbackUnlocked = false;
  private unlockPending = false;

 private audio: HTMLAudioElement | null =
  typeof Audio !== 'undefined' ? new Audio() : null;

private audioUrl: string | null = null;
  private utterance: SpeechSynthesisUtterance | null = null;

  private onComplete: SpeechCompletionCallback | null = null;
  private onSentenceStart: SentenceStartCallback | null = null;

  private wordFrame: number | null = null;

  // Kokoro currently returns audio without word timestamps. Estimate the
  // active word from the actual audio clock, weighted by word length.
  private startWordTracking(audio: HTMLAudioElement, index: number, generation: number): void {
    this.stopWordTracking();
    const words = this.sentences[index]?.match(/\S+/g) ?? [];
    const weights = words.map(word => Math.max(2, word.replace(/[^\p{L}\p{N}]/gu, '').length) + (/[,.!?;:]$/.test(word) ? 2 : 0));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    const tick = (): void => {
      if (generation !== this.generation || this.audio !== audio || !this.audioUrl) return;
      if (!audio.paused && Number.isFinite(audio.duration) && audio.duration > 0 && total > 0) {
        const position = Math.min(total - 0.0001, Math.max(0, audio.currentTime / audio.duration * total));
        let boundary = 0;
        const active = weights.findIndex(weight => (boundary += weight) > position);
        if (active !== this.currentWordIndex()) this.zone.run(() => this.currentWordIndex.set(active));
      }
      this.wordFrame = requestAnimationFrame(tick);
    };
    this.zone.runOutsideAngular(tick);
  }

  private stopWordTracking(): void {
    if (this.wordFrame !== null) cancelAnimationFrame(this.wordFrame);
    this.wordFrame = null;
  }

  private readonly audioCache = new Map<number, Promise<Blob>>();

  constructor() {
    this.loadVoices();
    this.synth?.addEventListener(
      'voiceschanged',
      this.handleVoicesChanged
    );
  }

  private readonly handleVoicesChanged = (): void => {
    this.zone.run(() => this.loadVoices());
  };

  private loadVoices(): void {
    if (!this.synth) return;

    const available = this.synth.getVoices();
    this.voices.set(available);
  }

  setVoice(name: string): void {
    this.selectedVoiceName.set(name);
  }

  splitSentences(text: string): string[] {
    return text
      .match(/[^.!?]+[.!?]+|[^.!?]+$/g)
      ?.map(sentence => sentence.trim())
      .filter(Boolean) ?? [];
  }

  speak(
    text: string,
    onComplete?: SpeechCompletionCallback,
    onSentenceStart?: SentenceStartCallback
  ): void {
    this.speakSentences(
      this.splitSentences(text),
      onComplete,
      onSentenceStart
    );
  }

  unlockAudio(): void {
    if (this.playbackUnlocked || this.unlockPending || !this.audio || this.audioUrl) return;
    const audio = this.audio;
    this.unlockPending = true;
    // A valid silent WAV, rather than attempting to play an empty element.
    audio.src = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQIAAAAAAA==';
    const generation = this.generation;
    void audio.play().then(() => {
      this.playbackUnlocked = true;
      if (generation === this.generation && !this.audioUrl) audio.pause();
    }).catch(error => {
      if (error?.name !== 'AbortError') console.debug('[Ish Kokoro TTS] Audio unlock:', error);
    }).finally(() => { this.unlockPending = false; });
  }

  speakSentences(
    sentences: string[],
    onComplete?: SpeechCompletionCallback,
    onSentenceStart?: SentenceStartCallback
  ): void {
    this.stop();

    const valid = sentences
      .map(sentence => sentence.trim())
      .filter(Boolean);

    if (!valid.length) {
      onComplete?.('completed');
      return;
    }

    if (!this.supported()) {
      onComplete?.('error');
      return;
    }

    this.sentences = valid;
    this.sentenceIndex = 0;
    this.onComplete = onComplete ?? null;
    this.onSentenceStart = onSentenceStart ?? null;

    this.preparingAudio.set(true);
    this.speaking.set(true);
    this.paused.set(false);

    const generation = this.generation;

    void this.playSentence(generation);
  }

  private readonly preparedAudio = new Map<string, Promise<Blob>>();

  prepareSentence(text: string): Promise<Blob> {
    const key = JSON.stringify([this.selectedVoiceName(), this.speechRate(), text.trim()]);
    const cached = this.preparedAudio.get(key);
    if (cached) return cached;
    const request = this.ttsApi.generate(text.trim(), this.selectedVoiceName(), this.speechRate());
    this.preparedAudio.set(key, request);
    void request.catch(() => { if (this.preparedAudio.get(key) === request) this.preparedAudio.delete(key); });
    if (this.preparedAudio.size > 64) this.preparedAudio.delete(this.preparedAudio.keys().next().value!);
    return request;
  }

  private prefetch(index: number): void {

  if (
    index < 0 ||
    index >= this.sentences.length ||
    this.audioCache.has(index)
  ) {
    return;
  }

  const request = this.prepareSentence(this.sentences[index]);

  void request.catch(() => undefined);

  this.audioCache.set(index, request);
}

  private async playSentence(
    generation: number
  ): Promise<void> {

    if (
      generation !== this.generation ||
      this.paused() ||
      this.sentenceIndex >= this.sentences.length
    ) {
      return;
    }

    const index = this.sentenceIndex;
    const attempt = `${generation}:${index}`;
    if (this.pendingPlay === attempt || this.audioUrl) return;
    this.pendingPlay = attempt;
    if (index === 0) this.preparingAudio.set(true);

    try {
      this.prefetch(index);
      this.prefetch(index + 1);

      const blob = await this.audioCache.get(index)!;

      if (generation !== this.generation) return;

      if (this.paused()) {
        // Audio is ready. Resume will start it.
        return;
      }

      this.cleanupAudio();

const audio = this.audio;

if (!audio) {
  throw new Error('Audio playback is unavailable.');
}

const url = URL.createObjectURL(blob);

this.audioUrl = url;
audio.src = url;
audio.load();

      audio.onended = () => {
        this.zone.run(() => {
          if (generation !== this.generation) return;
          this.finishSentence(generation);
        });
      };

      audio.onerror = () => {
        this.zone.run(() => {
          if (generation !== this.generation) return;

          this.cleanupAudio();
          this.finish('error');
        });
      };

      await audio.play();
      this.playbackUnlocked = true;

if (generation !== this.generation) {
  return;
}

if (this.paused()) {
  audio.pause();
  return;
}

      this.zone.run(() => {
        this.preparingAudio.set(false);
        this.currentSentenceIndex.set(index);
        this.currentWordIndex.set(-1);
        this.onSentenceStart?.(index);
      });
      this.startWordTracking(audio, index, generation);

      this.prefetch(index + 2);

    } catch (error) {
  if (generation !== this.generation) {
    return;
  }

  if (
    error instanceof DOMException &&
    error.name === 'AbortError'
  ) {
    this.preparingAudio.set(false);
    if (!this.paused()) this.finish('error');
    console.debug(
      '[Ish Kokoro TTS] Audio playback interrupted.'
    );
    return;
  }

  console.error(
    '[Ish Kokoro TTS] Audio request/playback failed:',
    error
  );

  this.zone.run(() => {
    this.cleanupAudio();
    this.finish('error');
  });
} finally {
  if (this.pendingPlay === attempt) this.pendingPlay = null;
}
  }

  private finishSentence(generation: number): void {
    if (generation !== this.generation) return;

    this.cleanupAudio();
    this.utterance = null;

    this.audioCache.delete(this.sentenceIndex);
    this.sentenceIndex++;

    if (this.sentenceIndex >= this.sentences.length) {
      if (!this.streamOpen) this.finish('completed');
      return;
    }

    if (!this.paused()) {
      void this.playSentence(generation);
    }
  }

  pause(): void {
    if (!this.speaking() || this.paused()) return;

    this.paused.set(true);
    this.audio?.pause();

    if (this.synth?.speaking) {
      this.synth.pause();
    }
  }

  resume(): void {

  if (
    !this.speaking() ||
    !this.paused()
  ) {
    return;
  }

  this.paused.set(false);

  const generation = this.generation;


  if (this.utterance) {

    if (this.synth?.paused) {

      this.synth.resume();

    } else if (!this.synth?.speaking) {

      this.synth?.speak(this.utterance);
    }

    return;
  }


  if (
    this.audio &&
    this.audioUrl
  ) {

    void this.audio.play().then(() => {
      if (generation === this.generation && !this.paused()) {
        this.preparingAudio.set(false);
        const index = this.sentenceIndex;
        if (this.currentSentenceIndex() !== index) {
          this.zone.run(() => {
            this.currentSentenceIndex.set(index);
            this.currentWordIndex.set(-1);
            this.onSentenceStart?.(index);
          });
        }
        if (this.audio) this.startWordTracking(this.audio, index, generation);
      }
    }).catch(() => {

      if (
        generation !== this.generation ||
        this.paused()
      ) {
        return;
      }

      this.finish('error');
    });

    return;
  }


  void this.playSentence(generation);
}

  togglePause(): void {
    if (this.paused()) {
      this.resume();
    } else {
      this.pause();
    }
  }

  stop(): void {
    this.generation++;

    this.cleanupAudio();
    this.synth?.cancel();
    this.audioCache.clear();

    this.resetState();
  }

  private finish(reason: SpeechCompletionReason): void {
    const callback = this.onComplete;

    this.stop();

    callback?.(reason);
  }

  startAudioFromUserGesture(): void {
    this.unlockAudio();
  }

  private cleanupAudio(): void {
  this.stopWordTracking();
  if (this.audio) {
    this.audio.onended = null;
    this.audio.onerror = null;
    this.audio.pause();
    this.audio.removeAttribute('src');
  }

  if (this.audioUrl) {
    URL.revokeObjectURL(this.audioUrl);
    this.audioUrl = null;
  }
}

  private resetState(): void {
    this.sentences = [];
    this.streamOpen = false;
    this.pendingPlay = null;
    this.sentenceIndex = 0;

    this.utterance = null;
    this.onComplete = null;
    this.onSentenceStart = null;

    this.preparingAudio.set(false);
    this.speaking.set(false);
    this.paused.set(false);

    this.currentWordIndex.set(-1);
    this.currentSentenceIndex.set(-1);
  }

  ngOnDestroy(): void {
    this.stop();

    this.synth?.removeEventListener(
      'voiceschanged',
      this.handleVoicesChanged
    );
  }

  setSpeechRate(rate: number): void {

  const safeRate = Number.isFinite(rate)

    ? Math.round(
        Math.min(
          1.5,
          Math.max(0.7, rate)
        ) * 100
      ) / 100

    : 1.0;

  this.speechRate.set(safeRate);
}
}