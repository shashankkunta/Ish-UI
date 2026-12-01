
import {
  Injectable,
  NgZone,
  OnDestroy,
  inject,
  signal
} from '@angular/core';

import { GeminiTtsApiService } from './gemini-tts-api';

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
  private readonly ttsApi = inject(GeminiTtsApiService);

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
  private sentenceIndex = 0;
  private generation = 0;
  private playbackUnlocked = false;

 private audio: HTMLAudioElement | null =
  typeof Audio !== 'undefined' ? new Audio() : null;

private audioUrl: string | null = null;
  private utterance: SpeechSynthesisUtterance | null = null;

  private onComplete: SpeechCompletionCallback | null = null;
  private onSentenceStart: SentenceStartCallback | null = null;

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
  if (this.playbackUnlocked || typeof Audio === 'undefined') {
    return;
  }

  const audio = new Audio();

  audio.muted = true;

  void audio.play()
    .then(() => {
      audio.pause();
      this.playbackUnlocked = true;
    })
    .catch(error => {
      console.warn(
        '[Ish Gemini TTS] Audio unlock failed:',
        error
      );
    });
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

  private prefetch(index: number): void {

  if (
    index < 0 ||
    index >= this.sentences.length ||
    this.audioCache.has(index)
  ) {
    return;
  }

  const request = this.ttsApi.generate(

    this.sentences[index],

    this.selectedVoiceName(),

    this.speechRate()

  );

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
    const text = this.sentences[index];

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
          this.playBrowserFallback(text, index, generation);
        });
      };

      await audio.play();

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
    console.debug(
      '[Ish Gemini TTS] Audio playback interrupted.'
    );
    return;
  }

  console.error(
    '[Ish Gemini TTS] Audio request/playback failed:',
    error
  );

  this.zone.run(() => {
    this.cleanupAudio();
    this.playBrowserFallback(text, index, generation);
  });
}
  }

  private playBrowserFallback(
    text: string,
    index: number,
    generation: number
  ): void {

    this.preparingAudio.set(false);

    if (!this.synth) {
      this.finish('error');
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);

    const browserVoice = this.voices().find(
      voice => voice.name === this.selectedVoiceName()
    );

    if (browserVoice) {
      utterance.voice = browserVoice;
      utterance.lang = browserVoice.lang;
    } else {
      utterance.lang = 'en-US';
    }

    utterance.rate = this.speechRate();

    this.utterance = utterance;

    utterance.onstart = () => {
      this.zone.run(() => {
        if (generation !== this.generation) return;

        this.currentSentenceIndex.set(index);
        this.currentWordIndex.set(-1);
        this.onSentenceStart?.(index);
      });
    };

    utterance.onboundary = event => {
      if (generation !== this.generation) return;
      if (event.name && event.name !== 'word') return;

      this.zone.run(() => {
        const prefix = text.slice(0, event.charIndex);
        this.currentWordIndex.set(
          (prefix.match(/\S+/g) ?? []).length
        );
      });
    };

    utterance.onend = () => {
      this.zone.run(() => {
        if (generation !== this.generation) return;
        this.utterance = null;
        this.finishSentence(generation);
      });
    };

    utterance.onerror = () => {
      this.zone.run(() => {
        if (generation !== this.generation) return;
        this.finish('error');
      });
    };

    if (!this.paused()) {
      this.synth.speak(utterance);
    }
  }

  private finishSentence(generation: number): void {
    if (generation !== this.generation) return;

    this.cleanupAudio();
    this.utterance = null;

    this.audioCache.delete(this.sentenceIndex);
    this.sentenceIndex++;

    if (this.sentenceIndex >= this.sentences.length) {
      this.finish('completed');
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
  const audio = this.audio;

  if (!audio) {
    return;
  }

  void audio.play().catch(error => {
    console.debug(
      '[Ish Gemini TTS] Initial playback attempt:',
      error
    );
  });
}

  private cleanupAudio(): void {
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
