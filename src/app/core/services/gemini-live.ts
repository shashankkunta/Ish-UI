
import {
  Injectable,
  OnDestroy,
  signal
} from '@angular/core';

export interface GeminiLiveSession {
  token: string;
  model: string;
  connectBefore: string;
}

export interface GeminiLiveCallbacks {
  onReady?: () => void;
  onInterrupted?: () => void;
  onInputTranscript?: (text: string) => void;
  onOutputTranscript?: (text: string) => void;
  onTurnComplete?: () => void;
  onError?: (error: Error) => void;
}

@Injectable({
  providedIn: 'root'
})
export class GeminiLive implements OnDestroy {

  readonly connected = signal(false);
  readonly listening = signal(false);
  readonly speaking = signal(false);

  readonly inputTranscript = signal('');
  readonly outputTranscript = signal('');

  readonly error = signal<string | null>(null);

  private socket: WebSocket | null = null;

  private microphone: MediaStream | null = null;

  private inputContext: AudioContext | null = null;
  private outputContext: AudioContext | null = null;

  private source: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private silence: GainNode | null = null;
  private rejectPendingConnection: ((error: Error) => void) | null = null;

  private readonly playbackNodes =
    new Set<AudioBufferSourceNode>();

  private nextPlaybackTime = 0;

  private callbacks: GeminiLiveCallbacks = {};

  private connectionVersion = 0;
  private microphoneVersion = 0;

  private microphoneStarting = false;

  private inputTranscriptParts: string[] = [];
  private outputTranscriptParts: string[] = [];

  private inputTranscriptPending = false;

  private readonly inputSampleRate = 16000;
  private readonly outputSampleRate = 24000;

  // ==================================================
  // CONNECT
  // ==================================================

  
async connect(
  session: GeminiLiveSession,
  callbacks: GeminiLiveCallbacks = {}
): Promise<void> {

  this.disconnect();

  const version = ++this.connectionVersion;

  this.callbacks = callbacks;
  this.error.set(null);
  this.resetTranscripts();

  const deadline = new Date(session.connectBefore).getTime();

  if (!Number.isFinite(deadline) || deadline <= Date.now()) {
    const error = new Error('Gemini Live token has expired');
    this.reportError(error);
    throw error;
  }

  const url =
  'wss://generativelanguage.googleapis.com/ws/' +
  'google.ai.generativelanguage.v1alpha.' +
  'GenerativeService.BidiGenerateContentConstrained' +
  '?access_token=' +
  encodeURIComponent(session.token);

  let socket: WebSocket;

  try {
    socket = new WebSocket(url);
  } catch (error) {
    this.reportError(error);
    throw error;
  }

  this.socket = socket;

  return new Promise<void>((resolve, reject) => {

    let settled = false;

    const isCurrent = (): boolean =>
      this.connectionVersion === version &&
      this.socket === socket;

    const resolveOnce = (): void => {
      if (settled) return;

      settled = true;
      this.rejectPendingConnection = null;
      resolve();
    };

    const rejectOnce = (error: Error): void => {
      if (settled) return;

      settled = true;
      this.rejectPendingConnection = null;
      reject(error);
    };

    this.rejectPendingConnection = rejectOnce;

    socket.onopen = () => {
      if (!isCurrent()) return;

      try {
        socket.send(
          JSON.stringify({
            setup: {
              model: session.model.startsWith('models/')
                ? session.model
                : `models/${session.model}`,

              generationConfig: {
                responseModalities: ['AUDIO']
              },

              inputAudioTranscription: {},
              outputAudioTranscription: {},

              realtimeInputConfig: {
                automaticActivityDetection: {}
              },

              systemInstruction: {
                parts: [
                  {
                    text:
                      'You are Ish, an interactive AI teacher. ' +
                      'Explain concepts clearly and naturally. ' +
                      'Listen carefully when the student interrupts. ' +
                      'Answer questions conversationally. ' +
                      'Do not assume answering a question advances ' +
                      'the current lesson. ' +
                      'Wait for the classroom to explicitly request ' +
                      'the next teaching segment.'
                  }
                ]
              }
            }
          })
        );
      } catch (error) {
        const normalized = this.normalizeError(error);

        this.reportError(normalized);
        rejectOnce(normalized);
        this.disconnect();
      }
    };

    socket.onmessage = async (event: MessageEvent) => {
  if (!isCurrent()) return;

  try {
    let rawMessage: string;

    if (typeof event.data === 'string') {
      rawMessage = event.data;

    } else if (event.data instanceof Blob) {
      rawMessage = await event.data.text();

    } else if (event.data instanceof ArrayBuffer) {
      rawMessage = new TextDecoder().decode(event.data);

    } else {
      console.error(
        '[Gemini Live] Unsupported WebSocket data type:',
        Object.prototype.toString.call(event.data)
      );
      return;
    }

    if (!isCurrent()) return;

    const message = JSON.parse(rawMessage);
        if (message.setupComplete) {
          this.connected.set(true);
          resolveOnce();
          this.callbacks.onReady?.();
        }

        const content = message.serverContent;
        if (!content) return;

        if (content.interrupted) {
          this.clearPlayback();
          this.callbacks.onInterrupted?.();
        }

        const inputText = content.inputTranscription?.text;

        if (
          typeof inputText === 'string' &&
          inputText.length > 0
        ) {
          this.appendInputTranscript(inputText);
        }

        const outputText = content.outputTranscription?.text;

        if (
          typeof outputText === 'string' &&
          outputText.length > 0
        ) {
          this.appendOutputTranscript(outputText);
        }

        const parts = content.modelTurn?.parts ?? [];

        for (const part of parts) {
          const audio = part.inlineData;

          if (
            audio?.data &&
            typeof audio.data === 'string' &&
            audio.mimeType?.startsWith('audio/pcm')
          ) {
            this.playAudio(audio.data);
          }
        }

        if (content.turnComplete) {
          this.callbacks.onTurnComplete?.();

          this.outputTranscriptParts = [];
          this.inputTranscriptPending = false;
        }

      } catch (error) {
        this.reportError(error);
      }
    };

    socket.onerror = () => {
      if (!isCurrent()) return;

      const error = new Error(
        'Gemini Live WebSocket connection failed'
      );

      this.reportError(error);
      rejectOnce(error);
    };

    socket.onclose = event => {
      if (!isCurrent()) return;

      const error = new Error(
  `Gemini Live connection closed: ${event.code}` +
  (event.reason ? ` — ${event.reason}` : '')
);

      this.socket = null;
      this.connected.set(false);
      console.error('[Gemini Live] WebSocket closed', {
  code: event.code,
  reason: event.reason,
  wasClean: event.wasClean
});

      this.stopMicrophone();
      this.clearPlayback();

      if (!settled) {
        this.reportError(error);
        rejectOnce(error);
      } else if (event.code !== 1000) {
        this.reportError(error);
      }
    };
  });
}


  // ==================================================
  // TRANSCRIPTS
  // ==================================================

  private resetTranscripts(): void {
    this.inputTranscriptParts = [];
    this.outputTranscriptParts = [];

    this.inputTranscriptPending = false;

    this.inputTranscript.set('');
    this.outputTranscript.set('');
  }

  private appendInputTranscript(
    text: string
  ): void {

    if (!text) return;

    // When a new student utterance begins after
    // the previous model response, start a new
    // input transcript.
    if (!this.inputTranscriptPending) {
      this.inputTranscriptParts = [];
      this.inputTranscriptPending = true;
    }

    this.inputTranscriptParts.push(text);

    const transcript =
      this.inputTranscriptParts.join('');

    this.inputTranscript.set(transcript);

    this.callbacks.onInputTranscript?.(
      transcript
    );
  }

  private appendOutputTranscript(
    text: string
  ): void {

    if (!text) return;

    this.outputTranscriptParts.push(text);

    const transcript =
      this.outputTranscriptParts.join('');

    this.outputTranscript.set(transcript);

    this.callbacks.onOutputTranscript?.(
      transcript
    );
  }

  // ==================================================
  // MICROPHONE
  // ==================================================

  async startMicrophone(): Promise<void> {

    if (!this.connected()) {
      throw new Error(
        'Gemini Live is not connected'
      );
    }

    if (
      this.listening() ||
      this.microphoneStarting
    ) {
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        'Microphone access is not supported in this browser.'
      );
    }

    const connectionVersion =
      this.connectionVersion;

    const microphoneVersion =
      ++this.microphoneVersion;

    this.microphoneStarting = true;

    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;

    let source: MediaStreamAudioSourceNode | null = null;
    let processor: ScriptProcessorNode | null = null;
    let silence: GainNode | null = null;

    const isCurrent = (): boolean =>
      this.connected() &&
      this.connectionVersion === connectionVersion &&
      this.microphoneVersion === microphoneVersion;

    try {

      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });

      if (!isCurrent()) {
        throw new Error(
          'Gemini Live disconnected while requesting microphone access.'
        );
      }

      context = new AudioContext();

      source =
        context.createMediaStreamSource(stream);

      // ScriptProcessorNode is retained for
      // compatibility with the existing classroom.
      // It can be replaced with AudioWorklet later.
      processor =
        context.createScriptProcessor(
          2048,
          1,
          1
        );

      silence = context.createGain();
      silence.gain.value = 0;

      const audioContext = context;

      processor.onaudioprocess = event => {

        if (
          !isCurrent() ||
          !this.listening()
        ) {
          return;
        }

        const samples =
          event.inputBuffer.getChannelData(0);

        const resampled = this.resample(
          samples,
          audioContext.sampleRate,
          this.inputSampleRate
        );

        const pcm = new Int16Array(
          resampled.length
        );

        for (
          let i = 0;
          i < resampled.length;
          i++
        ) {
          const sample = Math.max(
            -1,
            Math.min(1, resampled[i])
          );

          pcm[i] = sample < 0
            ? sample * 32768
            : sample * 32767;
        }

        const bytes =
          new Uint8Array(pcm.buffer);

        this.send({
          realtimeInput: {
            audio: {
              data: this.toBase64(bytes),
              mimeType:
                `audio/pcm;rate=${this.inputSampleRate}`
            }
          }
        });
      };

      source.connect(processor);
      processor.connect(silence);
      silence.connect(context.destination);

      await context.resume();

      if (!isCurrent()) {
        throw new Error(
          'Gemini Live disconnected during microphone initialization.'
        );
      }

      this.microphone = stream;
      this.inputContext = context;

      this.source = source;
      this.processor = processor;
      this.silence = silence;

      this.listening.set(true);

    } catch (error) {

      processor?.disconnect();
      source?.disconnect();
      silence?.disconnect();

      stream?.getTracks().forEach(
        track => track.stop()
      );

      if (context) {
        void context.close().catch(() => {});
      }

      throw error;

    } finally {

      if (
        this.microphoneVersion ===
        microphoneVersion
      ) {
        this.microphoneStarting = false;
      }
    }
  }

  stopMicrophone(): void {

    ++this.microphoneVersion;

    this.microphoneStarting = false;

    const wasListening =
      this.listening();

    this.listening.set(false);

    if (this.processor) {
      this.processor.onaudioprocess = null;
      this.processor.disconnect();
    }

    this.source?.disconnect();
    this.silence?.disconnect();

    this.processor = null;
    this.source = null;
    this.silence = null;

    this.microphone
      ?.getTracks()
      .forEach(track => track.stop());

    this.microphone = null;

    const context = this.inputContext;
    this.inputContext = null;

    if (context) {
      void context.close().catch(() => {});
    }

    if (
      wasListening &&
      this.connected()
    ) {
      this.send({
        realtimeInput: {
          audioStreamEnd: true
        }
      });
    }
  }

  // ==================================================
  // SEND TEXT
  // ==================================================

  sendText(text: string): void {

    const message = text.trim();

    if (!message) return;

    this.send({
      clientContent: {
        turns: [
          {
            role: 'user',
            parts: [
              {
                text: message
              }
            ]
          }
        ],
        turnComplete: true
      }
    });
  }

  private send(message: object): void {

    if (
      this.socket?.readyState ===
      WebSocket.OPEN
    ) {
      this.socket.send(
        JSON.stringify(message)
      );
    }
  }

  // ==================================================
  // AUDIO PLAYBACK
  // ==================================================

  private playAudio(base64: string): void {

    const context =
      this.outputContext ??
      new AudioContext();

    this.outputContext = context;

    void context.resume().catch(error => {
      this.reportError(error);
    });

    const binary = atob(base64);

    const sampleCount =
      Math.floor(binary.length / 2);

    if (sampleCount === 0) return;

    const buffer = context.createBuffer(
      1,
      sampleCount,
      this.outputSampleRate
    );

    const samples =
      buffer.getChannelData(0);

    for (
      let i = 0;
      i < sampleCount;
      i++
    ) {

      const lo =
        binary.charCodeAt(i * 2);

      const hi =
        binary.charCodeAt(i * 2 + 1);

      let value =
        lo | (hi << 8);

      if (value >= 32768) {
        value -= 65536;
      }

      samples[i] =
        value / 32768;
    }

    const source =
      context.createBufferSource();

    source.buffer = buffer;
    source.connect(context.destination);

    source.onended = () => {

      this.playbackNodes.delete(source);

      source.disconnect();

      if (
        this.playbackNodes.size === 0
      ) {
        this.speaking.set(false);
      }
    };

    const start = Math.max(
      context.currentTime,
      this.nextPlaybackTime
    );

    this.playbackNodes.add(source);
    this.speaking.set(true);

    this.nextPlaybackTime =
      start + buffer.duration;

    try {
      source.start(start);
    } catch (error) {
      this.playbackNodes.delete(source);
      source.disconnect();

      if (
        this.playbackNodes.size === 0
      ) {
        this.speaking.set(false);
      }

      this.reportError(error);
    }
  }

  clearPlayback(): void {

    for (
      const source of this.playbackNodes
    ) {

      source.onended = null;

      try {
        source.stop();
      } catch {
        // Source already stopped.
      }

      source.disconnect();
    }

    this.playbackNodes.clear();

    this.nextPlaybackTime = 0;

    this.speaking.set(false);
  }

  // ==================================================
  // AUDIO HELPERS
  // ==================================================

  private resample(
    input: Float32Array,
    inputRate: number,
    outputRate: number
  ): Float32Array {

    if (inputRate === outputRate) {
      return input;
    }

    const ratio =
      inputRate / outputRate;

    const outputLength = Math.floor(
      input.length / ratio
    );

    const output =
      new Float32Array(outputLength);

    for (
      let i = 0;
      i < outputLength;
      i++
    ) {

      const position =
        i * ratio;

      const left =
        Math.floor(position);

      const right = Math.min(
        left + 1,
        input.length - 1
      );

      const fraction =
        position - left;

      output[i] =
        input[left] * (1 - fraction) +
        input[right] * fraction;
    }

    return output;
  }

  private toBase64(
    bytes: Uint8Array
  ): string {

    let binary = '';

    for (const byte of bytes) {
      binary += String.fromCharCode(byte);
    }

    return btoa(binary);
  }

  // ==================================================
  // ERRORS
  // ==================================================

  private normalizeError(
    error: unknown
  ): Error {

    return error instanceof Error
      ? error
      : new Error(String(error));
  }

  private reportError(
    error: unknown
  ): void {

    const normalized =
      this.normalizeError(error);

    this.error.set(
      normalized.message
    );

    this.callbacks.onError?.(
      normalized
    );
  }


sendLessonContext(context: {
  lessonTitle: string;
  subject: string;
  chapter: string;
  stepTitle: string;
  explanation: string;
  currentSentenceIndex: number;
  currentPhase: string;
  code?: string;
}): void {

  if (!this.connected()) {
    throw new Error(
      'Cannot send lesson context: Gemini Live is not connected.'
    );
  }

  const explanation =
    context.explanation.trim();

  const sentences = explanation
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean);

  const sentenceIndex = Math.max(
    0,
    Math.min(
      context.currentSentenceIndex,
      Math.max(0, sentences.length - 1)
    )
  );

  const remainingExplanation =
    sentences.slice(sentenceIndex).join(' ');

  const lessonContext = [
    'CLASSROOM CONTEXT',
    `Subject: ${context.subject}`,
    `Chapter: ${context.chapter}`,
    `Lesson: ${context.lessonTitle}`,
    `Current step: ${context.stepTitle}`,
    `Teaching phase: ${context.currentPhase}`,
    '',
    'CURRENT LESSON EXPLANATION:',
    explanation,
    '',
    'CURRENT TEACHING CHECKPOINT:',
    `Sentence index: ${sentenceIndex}`,
    '',
    'REMAINING EXPLANATION:',
    remainingExplanation,
    '',
    'CURRENT CODE:',
    context.code?.trim() || 'No code is displayed.',
    '',
    'INSTRUCTIONS:',
    'Use this lesson context to answer student questions.',
    'Do not invent facts that contradict the supplied lesson.',
    'If the student asks a question, answer it before continuing.',
    'Do not automatically advance the lesson.',
    'Wait for an explicit request to resume teaching.'
  ].join('\n');

  this.send({
    clientContent: {
      turns: [
        {
          role: 'user',
          parts: [
            {
              text: lessonContext
            }
          ]
        }
      ],
      turnComplete: false
    }
  });
}


  // ==================================================
  // DISCONNECT
  // ==================================================

  

disconnect(): void {

  ++this.connectionVersion;

  const rejectPending = this.rejectPendingConnection;
  this.rejectPendingConnection = null;

  if (rejectPending) {
    rejectPending(
      new Error('Gemini Live connection cancelled')
    );
  }

  this.stopMicrophone();
  this.clearPlayback();

  const socket = this.socket;
  this.socket = null;

  if (socket) {
    socket.onopen = null;
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;

    if (
      socket.readyState === WebSocket.OPEN ||
      socket.readyState === WebSocket.CONNECTING
    ) {
      socket.close();
    }
  }

  this.connected.set(false);

  const outputContext = this.outputContext;
  this.outputContext = null;

  if (outputContext) {
    void outputContext.close().catch(() => {});
  }

  this.resetTranscripts();
  this.callbacks = {};
}



  ngOnDestroy(): void {
    this.disconnect();
  }
}
