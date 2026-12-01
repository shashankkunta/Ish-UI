import {
  Injectable,
  NgZone,
  OnDestroy,
  inject,
  signal
} from '@angular/core';

export interface StudentSpeechResult {
  transcript: string;
  isFinal: boolean;
}

export type ListeningOutcome =
  | 'submitted'
  | 'empty'
  | 'error';

interface RecognitionAlternative {
  transcript: string;
}

interface RecognitionResult {
  isFinal: boolean;
  [index: number]: RecognitionAlternative;
}

interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
}

interface RecognitionErrorEvent {
  error: string;
}

interface BrowserRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;

  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;

  start(): void;
  stop(): void;
  abort(): void;
}

type RecognitionConstructor =
  new () => BrowserRecognition;

type SpeechWindow = Window & {
  SpeechRecognition?: RecognitionConstructor;
  webkitSpeechRecognition?: RecognitionConstructor;
};

@Injectable({
  providedIn: 'root'
})
export class StudentSpeech implements OnDestroy {

  private readonly zone = inject(NgZone);

  private readonly recognitionConstructor:
    RecognitionConstructor | undefined =
      typeof window === 'undefined'
        ? undefined
        : (
            window as SpeechWindow
          ).SpeechRecognition ??
          (
            window as SpeechWindow
          ).webkitSpeechRecognition;

  readonly supported = signal(
    !!this.recognitionConstructor
  );

  readonly listening = signal(false);

  readonly transcript = signal('');

  readonly error = signal('');

  private recognition: BrowserRecognition | null = null;

  private finalTranscript = '';

  private onFinalResult:
    ((transcript: string) => void) | null = null;

  private onListeningFinished:
    ((outcome: ListeningOutcome) => void) | null = null;

  private session = 0;

  // ==================================================
  // START RECOGNITION
  // ==================================================

  start(
    onFinalResult?: (transcript: string) => void,
    onListeningFinished?: (outcome: ListeningOutcome) => void
  ): boolean {

    const Recognition = this.recognitionConstructor;

    if (!Recognition || this.listening()) {
      return false;
    }

    this.stop();

    const session = ++this.session;

    this.transcript.set('');
    this.error.set('');
    this.finalTranscript = '';

    this.onFinalResult = onFinalResult ?? null;

    this.onListeningFinished =
      onListeningFinished ?? null;

    try {

      const recognition = new Recognition();

      recognition.lang = 'en-US';
      recognition.continuous = false;
      recognition.interimResults = true;

      this.recognition = recognition;

      // ==============================================
      // RECOGNITION RESULTS
      // ==============================================

      recognition.onresult = event => {

        if (session !== this.session) {
          return;
        }

        this.zone.run(() => {

          const finalParts: string[] = [];
          const interimParts: string[] = [];

          for (
            let index = 0;
            index < event.results.length;
            index++
          ) {

            const result = event.results[index];

            const text =
              result[0]?.transcript?.trim() ?? '';

            if (!text) {
              continue;
            }

            if (result.isFinal) {

              finalParts.push(text);

            } else {

              interimParts.push(text);

            }
          }

          this.finalTranscript =
            finalParts.join(' ');

          this.transcript.set(
            [
              ...finalParts,
              ...interimParts
            ].join(' ').trim()
          );

        });
      };

      // ==============================================
      // RECOGNITION ERRORS
      // ==============================================

      recognition.onerror = event => {

        if (session !== this.session) {
          return;
        }

        this.zone.run(() => {

          const messages: Record<string, string> = {

            'not-allowed':
              'Microphone permission was denied.',

            'service-not-allowed':
              'Speech recognition permission was denied.',

            'audio-capture':
              'No microphone was found.',

            'no-speech':
              'No speech was detected. Try again.',

            'network':
              'Speech recognition is unavailable due to a network error.',

            'aborted':
              'Microphone recognition was interrupted.'

          };

          this.error.set(
            messages[event.error] ??
            `Speech recognition error: ${event.error}`
          );

          this.completeSession(session, 'error');

        });
      };

      // ==============================================
      // RECOGNITION FINISHED
      // ==============================================

      recognition.onend = () => {

        if (session !== this.session) {
          return;
        }

        this.zone.run(() => {

          const outcome: ListeningOutcome =
            this.error()
              ? 'error'
              : this.finalTranscript.trim()
                ? 'submitted'
                : 'empty';

          this.completeSession(session, outcome);

        });
      };

      this.listening.set(true);

      recognition.start();

      return true;

    } catch {

      this.stop();

      this.error.set(
        'Unable to start microphone recognition.'
      );

      return false;
    }
  }

  // ==================================================
  // COMPLETE CURRENT SESSION
  // ==================================================

  private completeSession(
    session: number,
    outcome: ListeningOutcome
  ): void {

    if (session !== this.session) {
      return;
    }

    const result = this.finalTranscript.trim();

    const resultCallback = this.onFinalResult;

    const finishedCallback =
      this.onListeningFinished;

    const recognition = this.recognition;

    ++this.session;

    this.recognition = null;

    this.onFinalResult = null;

    this.onListeningFinished = null;

    this.finalTranscript = '';

    this.listening.set(false);

    if (recognition) {

      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;

      if (outcome === 'error') {

        try {
          recognition.abort();
        } catch {
          // Recognition may already have ended.
        }

      }
    }

    if (outcome === 'submitted' && result) {

      this.transcript.set(result);

      resultCallback?.(result);

    }

    finishedCallback?.(outcome);
  }

  // ==================================================
  // FINISH RECORDING AND KEEP RESULT
  // ==================================================

  finish(): void {

    const recognition = this.recognition;

    if (!recognition || !this.listening()) {
      return;
    }

    try {

      recognition.stop();

    } catch {

      this.error.set(
        'Unable to finish microphone recognition.'
      );

      this.completeSession(
        this.session,
        'error'
      );
    }
  }

  // ==================================================
  // CANCEL RECORDING
  // ==================================================

  stop(): void {

    ++this.session;

    const recognition = this.recognition;

    this.recognition = null;

    this.onListeningFinished = null;

    this.onFinalResult = null;

    this.finalTranscript = '';

    this.listening.set(false);

    if (recognition) {

      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;

      try {

        recognition.abort();

      } catch {

        // Recognition may already have ended.

      }
    }
  }

  ngOnDestroy(): void {

    this.stop();

  }
}