import {
  Component,
  OnInit,
  OnDestroy,
  inject,
  signal
} from '@angular/core';

import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';

import {
  AccountSettingsService,
  AiPreferences,
  TeachingStyle,
  ExplanationDepth,
  ResponseLength,
  TeachingLanguage,
  KnowledgeCheckMode
} from '../../../core/services/account-settings';

import {
  GeminiTtsApiService
} from '../../../core/services/gemini-tts-api';

interface KokoroVoice {
  id: string;
  name: string;
  gender: string;
  description: string;
}

@Component({
  selector: 'app-ai-preferences',
  standalone: true,
  imports: [
    FormsModule,
    MatIconModule,
    MatSelectModule,
    MatFormFieldModule,
    MatSlideToggleModule
  ],
  templateUrl: './ai-preferences.html',
  styleUrl: './ai-preferences.scss'
})
export class AiPreferencesComponent
  implements OnInit, OnDestroy {

  private readonly service =
    inject(AccountSettingsService);

  private readonly ttsApi =
    inject(GeminiTtsApiService);

  readonly loading = signal(true);
  readonly saving = signal(false);

  readonly error = signal('');
  readonly success = signal('');

  readonly previewLoading = signal(false);
  readonly previewPlaying = signal(false);
  readonly previewError = signal('');

  private previewAudio: HTMLAudioElement | null = null;

  private previewUrl: string | null = null;

  private previewRequestId = 0;

  private destroyed = false;

  preferences: AiPreferences | null = null;

  readonly previewText =
    "Hello! I'm Ish, your personal AI teacher. " +
    "Together, we'll make learning simple, " +
    "interactive and enjoyable. " +
    "Let's discover something new today.";

  // ==========================================
  // TEACHING STYLE
  // ==========================================

  readonly styles: {
    value: TeachingStyle;
    label: string;
    description: string;
    icon: string;
  }[] = [
    {
      value: 'FRIENDLY',
      label: 'Friendly Teacher',
      description:
        'Supportive, conversational explanations.',
      icon: 'sentiment_satisfied'
    },
    {
      value: 'PROFESSIONAL',
      label: 'Professional Teacher',
      description:
        'Structured and direct instruction.',
      icon: 'school'
    },
    {
      value: 'SOCRATIC',
      label: 'Socratic Teacher',
      description:
        'Guides learning through questions.',
      icon: 'psychology'
    }
  ];

  // ==========================================
  // EXPLANATION DEPTH
  // ==========================================

  readonly depths: {
    value: ExplanationDepth;
    label: string;
    description: string;
  }[] = [
    {
      value: 'SIMPLE',
      label: 'Simple',
      description:
        'Focus on essential concepts.'
    },
    {
      value: 'BALANCED',
      label: 'Balanced',
      description:
        'Combine clarity with useful detail.'
    },
    {
      value: 'DETAILED',
      label: 'Detailed',
      description:
        'Explore concepts more deeply.'
    }
  ];

  readonly lengths: {
    value: ResponseLength;
    label: string;
  }[] = [
    { value: 'SHORT', label: 'Short' },
    { value: 'MEDIUM', label: 'Medium' },
    { value: 'LONG', label: 'Long' }
  ];

  readonly languages: {
    value: TeachingLanguage;
    label: string;
  }[] = [
    { value: 'en', label: 'English' },
    { value: 'es', label: 'Spanish' },
    { value: 'hi', label: 'Hindi' },
    { value: 'te', label: 'Telugu' }
  ];

  // ==========================================
  // KOKORO VOICES
  // ==========================================

  readonly kokoroVoices: KokoroVoice[] = [
    {
      id: 'af_heart',
      name: 'Heart',
      gender: 'Female',
      description: 'Warm and expressive'
    },
    {
      id: 'af_bella',
      name: 'Bella',
      gender: 'Female',
      description: 'Gentle and friendly'
    },
    {
      id: 'af_sarah',
      name: 'Sarah',
      gender: 'Female',
      description: 'Clear and composed'
    },
    {
      id: 'am_michael',
      name: 'Michael',
      gender: 'Male',
      description: 'Natural and conversational'
    },
    {
      id: 'am_adam',
      name: 'Adam',
      gender: 'Male',
      description: 'Deep and steady'
    }
  ];

  // ==========================================
  // KNOWLEDGE CHECK MODES
  // ==========================================

  readonly knowledgeCheckModes: {
    value: KnowledgeCheckMode;
    label: string;
    description: string;
  }[] = [
    {
      value: 'off',
      label: 'Off — Manual only',
      description:
        'Start knowledge checks manually whenever you want.'
    },
    {
      value: 'adaptive',
      label: 'Adaptive — Recommended',
      description:
        'Ish periodically checks your understanding during lessons.'
    },
    {
      value: 'frequent',
      label: 'Frequent — More practice',
      description:
        'Ish checks your understanding more frequently.'
    }
  ];

  // ==========================================
  // LIFECYCLE
  // ==========================================

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  ngOnDestroy(): void {

    this.destroyed = true;

    this.stopVoicePreview();
  }

  // ==========================================
  // LOAD PREFERENCES
  // ==========================================

  async load(): Promise<void> {

    this.stopVoicePreview();

    this.loading.set(true);
    this.error.set('');
    this.success.set('');
    this.previewError.set('');

    try {

      const response = await firstValueFrom(
        this.service.getAiPreferences()
      );

      if (this.destroyed) return;

      this.preferences = {
        ...response,

        knowledgeCheckMode:
          response.knowledgeCheckMode ?? 'adaptive'
      };

      if (this.preferences.teachingLanguage === 'en') {

        this.preferences.voiceName =
          this.resolveKokoroVoice(
            this.preferences.voiceName
          );

        this.preferences.speechRate =
          this.normalizeKokoroSpeed(
            this.preferences.speechRate
          );
      }

    } catch {

      if (this.destroyed) return;

      this.error.set(
        'Unable to load AI preferences.'
      );

    } finally {

      if (!this.destroyed) {
        this.loading.set(false);
      }
    }
  }

  // ==========================================
  // TEACHING PREFERENCES
  // ==========================================

  selectStyle(value: TeachingStyle): void {

    if (!this.preferences || this.saving()) return;

    this.preferences.teachingStyle = value;

    this.onPreferenceChanged();
  }

  selectDepth(value: ExplanationDepth): void {

    if (!this.preferences || this.saving()) return;

    this.preferences.explanationDepth = value;

    this.onPreferenceChanged();
  }

  selectLength(value: ResponseLength): void {

    if (!this.preferences || this.saving()) return;

    this.preferences.responseLength = value;

    this.onPreferenceChanged();
  }

  onPreferenceChanged(): void {

    this.success.set('');
  }

  // ==========================================
  // TEACHING LANGUAGE
  // ==========================================

  onLanguageChanged(
    language: TeachingLanguage
  ): void {

    if (!this.preferences || this.saving()) return;

    this.stopVoicePreview();

    this.previewError.set('');

    this.preferences.teachingLanguage = language;

    if (language === 'en') {

      this.preferences.voiceName =
        this.resolveKokoroVoice(
          this.preferences.voiceName
        );

      this.preferences.speechRate =
        this.normalizeKokoroSpeed(
          this.preferences.speechRate
        );
    }

    this.onPreferenceChanged();
  }

  // ==========================================
  // VOICE SELECTION
  // ==========================================

  selectVoice(voiceId: string): void {

    if (
      !this.preferences ||
      this.saving() ||
      this.preferences.teachingLanguage !== 'en'
    ) {
      return;
    }

    const validVoice = this.kokoroVoices.some(
      voice => voice.id === voiceId
    );

    if (!validVoice) return;

    this.stopVoicePreview();

    this.previewError.set('');

    this.preferences.voiceName = voiceId;

    this.onPreferenceChanged();
  }

  selectedVoiceName(): string {

    const voiceId = this.resolveKokoroVoice(
      this.preferences?.voiceName ?? null
    );

    return this.kokoroVoices.find(
      voice => voice.id === voiceId
    )?.name ?? 'Heart';
  }

  private resolveKokoroVoice(
    voiceName: string | null
  ): string {

    if (
      voiceName &&
      this.kokoroVoices.some(
        voice => voice.id === voiceName
      )
    ) {
      return voiceName;
    }

    // Compatibility with previous Gemini voice IDs.

    switch (voiceName) {

      case 'Aoede':
        return 'af_bella';

      case 'Leda':
        return 'af_sarah';

      case 'Puck':
      case 'Orus':
        return 'am_michael';

      case 'Charon':
      case 'Fenrir':
        return 'am_adam';

      case 'Kore':
      case 'Zephyr':
      default:
        return 'af_heart';
    }
  }

  // ==========================================
  // SPEAKING SPEED
  // ==========================================

  onSpeechRateChanged(value: number): void {

    if (!this.preferences || this.saving()) return;

    this.stopVoicePreview();

    this.previewError.set('');

    this.preferences.speechRate =
      this.normalizeKokoroSpeed(Number(value));

    this.onPreferenceChanged();
  }

  private normalizeKokoroSpeed(
    speed: number
  ): number {

    if (!Number.isFinite(speed)) {
      return 1;
    }

    return Math.round(
      Math.min(1.5, Math.max(0.7, speed)) * 100
    ) / 100;
  }

  speechRateLabel(): string {

    const speed =
      this.preferences?.speechRate ?? 1;

    if (speed < 0.9) {
      return 'Slower';
    }

    if (speed > 1.1) {
      return 'Faster';
    }

    return 'Natural';
  }

  // ==========================================
  // VOICE PREVIEW
  // ==========================================

  async toggleVoicePreview(): Promise<void> {

    if (
      this.previewLoading() ||
      this.previewPlaying()
    ) {

      this.stopVoicePreview();

      return;
    }

    await this.playVoicePreview();
  }

  async playVoicePreview(): Promise<void> {

    if (
      !this.preferences ||
      this.destroyed ||
      this.saving() ||
      this.preferences.teachingLanguage !== 'en'
    ) {
      return;
    }

    this.stopVoicePreview();

    this.previewError.set('');

    const requestId = this.previewRequestId;

    const voice = this.resolveKokoroVoice(
      this.preferences.voiceName
    );

    const speed = this.normalizeKokoroSpeed(
      this.preferences.speechRate
    );

    this.previewLoading.set(true);

    try {

      const audioBlob = await this.ttsApi.generate(
        this.previewText,
        voice,
        speed
      );

      // Ignore responses from cancelled or outdated
      // preview requests.

      if (
        this.destroyed ||
        requestId !== this.previewRequestId
      ) {
        return;
      }

      if (!audioBlob || audioBlob.size === 0) {

        throw new Error(
          'Empty voice preview response'
        );
      }

      this.previewUrl =
        URL.createObjectURL(audioBlob);

      const audio = new Audio(this.previewUrl);

      this.previewAudio = audio;

      audio.onended = () => {

        if (
          requestId === this.previewRequestId
        ) {

          this.stopVoicePreview();
        }
      };

      audio.onerror = () => {

        if (
          requestId === this.previewRequestId
        ) {

          this.stopVoicePreview();

          this.previewError.set(
            'Unable to play the voice preview.'
          );
        }
      };

      await audio.play();

      if (
        this.destroyed ||
        requestId !== this.previewRequestId
      ) {

        audio.pause();

        return;
      }

      this.previewLoading.set(false);

      this.previewPlaying.set(true);

    } catch {

      if (
        this.destroyed ||
        requestId !== this.previewRequestId
      ) {
        return;
      }

      this.stopVoicePreview();

      this.previewError.set(
        'Unable to play the voice preview. ' +
        'Please try again and ensure the voice service is running.'
      );
    }
  }

  stopVoicePreview(): void {

    this.previewRequestId++;

    if (this.previewAudio) {

      this.previewAudio.onended = null;
      this.previewAudio.onerror = null;

      this.previewAudio.pause();

      this.previewAudio.removeAttribute('src');

      this.previewAudio.load();

      this.previewAudio = null;
    }

    if (this.previewUrl) {

      URL.revokeObjectURL(this.previewUrl);

      this.previewUrl = null;
    }

    this.previewLoading.set(false);

    this.previewPlaying.set(false);
  }

  // ==========================================
  // KNOWLEDGE CHECK PREFERENCES
  // ==========================================

  selectKnowledgeCheckMode(
    mode: KnowledgeCheckMode
  ): void {

    if (!this.preferences || this.saving()) return;

    if (
      !this.knowledgeCheckModes.some(
        item => item.value === mode
      )
    ) {
      return;
    }

    this.preferences.knowledgeCheckMode = mode;

    this.onPreferenceChanged();
  }

  knowledgeCheckDescription(): string {

    const mode =
      this.preferences?.knowledgeCheckMode ??
      'adaptive';

    return this.knowledgeCheckModes.find(
      item => item.value === mode
    )?.description ?? '';
  }

  // ==========================================
  // SAVE PREFERENCES
  // ==========================================

  async save(): Promise<void> {

    if (
      !this.preferences ||
      this.saving() ||
      this.destroyed
    ) {
      return;
    }

    this.stopVoicePreview();

    this.error.set('');
    this.success.set('');

    const payload: AiPreferences = {
      ...this.preferences
    };

    if (payload.teachingLanguage === 'en') {

      payload.voiceName =
        this.resolveKokoroVoice(
          payload.voiceName
        );

      payload.speechRate =
        this.normalizeKokoroSpeed(
          payload.speechRate
        );
    }

    if (
      !Number.isFinite(payload.speechRate) ||
      payload.speechRate < 0.5 ||
      payload.speechRate > 2
    ) {

      this.error.set(
        'Invalid speech speed.'
      );

      return;
    }

    this.saving.set(true);

    try {

      const response = await firstValueFrom(
        this.service.saveAiPreferences(payload)
      );

      if (this.destroyed) return;

      this.preferences = response;

      this.success.set(
        'AI tutor preferences saved successfully.'
      );

    } catch {

      if (this.destroyed) return;

      this.error.set(
        'Unable to save AI preferences.'
      );

    } finally {

      if (!this.destroyed) {
        this.saving.set(false);
      }
    }
  }
}