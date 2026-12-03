import { Component, HostListener, computed, input, output, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

export type ClassroomScreenMode = 'standard' | 'theater';
export type PlayerPlaybackState =
  'idle' | 'teaching' | 'listening' | 'answering' | 'waiting-for-student' | 'paused';

@Component({
  selector: 'app-classroom-player',
  standalone: true,
  imports: [MatIconModule],
  templateUrl: './classroom-player.html',
  styleUrl: './classroom-player.scss',
})
export class ClassroomPlayer {
  readonly screenMode = input.required<ClassroomScreenMode>();
  readonly fullscreenActive = input.required<boolean>();
  readonly screenError = input.required<string>();
  readonly progress = input.required<number>();
  readonly currentStepIndex = input.required<number>();
  readonly stepCount = input.required<number>();
  readonly isLastStep = input.required<boolean>();
  readonly playbackState = input.required<PlayerPlaybackState>();
  readonly liveModeEnabled = input.required<boolean>();
  readonly liveModeLoading = input.required<boolean>();
  readonly voiceSupported = input.required<boolean>();
  readonly captionsEnabled = input.required<boolean>();
  readonly speechRate = input(1);
  readonly voices = input<ReadonlyArray<{ id: string; name: string; gender: string }>>([]);
  readonly voiceName = input('');
  readonly voiceSettingsDisabled = input(false);
  readonly autoAdvance = input(false);
  readonly knowledgeCheckMode = input('adaptive');
  readonly knowledgeCheckDisabled = input(false);
  readonly shortcutsBlocked = input(false);
  readonly settingsOpen = signal(false);
  readonly speechRateChanged = output<number>();
  readonly voiceChanged = output<string>();
  readonly autoAdvanceRequested = output<void>();
  readonly knowledgeCheckChanged = output<string>();
  readonly canPlay = computed(
    () =>
      this.voiceSupported() &&
      !this.liveModeEnabled() &&
      !this.liveModeLoading() &&
      !['listening', 'answering', 'waiting-for-student'].includes(this.playbackState()),
  );

  readonly sentenceCount = input(0);
  readonly sentenceIndex = input(-1);
  readonly seekEnabled = input(false);
  readonly sentenceRequested = output<number>();
  readonly followRequested = output<void>();
  seekFromInput(event: Event): void {
    if (this.seekEnabled())
      this.sentenceRequested.emit(Number((event.target as HTMLInputElement).value));
  }
  @HostListener('document:keydown', ['$event'])
  handleShortcut(event: KeyboardEvent): void {
    // Classroom shortcuts, except while interacting with editable controls.
    if (
      (event.target instanceof Element &&
        event.target.closest(
          'input, textarea, select, button, [contenteditable], [role="textbox"], .monaco-editor, [role="dialog"]',
        )) ||
      event.defaultPrevented ||
      event.repeat ||
      event.isComposing ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey ||
      this.shortcutsBlocked() ||
      this.settingsOpen()
    )
      return;
    switch (event.key.toLowerCase()) {
      case ' ':
      case 'k':
        if (!this.canPlay()) return;
        this.playRequested.emit();
        break;
      case 'f':
        this.fullscreenRequested.emit();
        break;
      case 'c':
        this.captionsRequested.emit();
        break;
      case 'arrowleft':
        if (!this.seekEnabled() || this.sentenceIndex() <= 0) return;
        this.sentenceRequested.emit(this.sentenceIndex() - 1);
        break;
      case 'arrowright':
        if (!this.seekEnabled() || this.sentenceIndex() + 1 >= this.sentenceCount()) return;
        this.sentenceRequested.emit(this.sentenceIndex() + 1);
        break;
      case 't':
        this.screenModeChanged.emit(this.screenMode() === 'theater' ? 'standard' : 'theater');
        break;
      default:
        return;
    }
    event.preventDefault();
  }
  readonly subtitle = input('');
  readonly liveSpeaking = input(false);
  readonly liveListening = input(false);
  readonly teacherVisible = signal(true);
  readonly teacherStatus = computed(() => {
    if (this.liveModeLoading()) return 'Connecting';
    if (this.liveModeEnabled()) {
      return this.liveSpeaking()
        ? 'Speaking live'
        : this.liveListening()
          ? 'Listening'
          : 'Live connected';
    }
    switch (this.playbackState()) {
      case 'teaching':
        return 'Teaching';
      case 'paused':
        return 'Paused';
      case 'answering':
        return 'Answering';
      case 'listening':
        return 'Listening';
      case 'waiting-for-student':
        return 'Waiting for you';
      default:
        return 'Ready';
    }
  });
  readonly screenModeChanged = output<ClassroomScreenMode>();
  readonly fullscreenRequested = output<void>();
  readonly previousRequested = output<void>();
  readonly nextRequested = output<void>();
  readonly playRequested = output<void>();
  readonly stopRequested = output<void>();
  readonly captionsRequested = output<void>();
}
