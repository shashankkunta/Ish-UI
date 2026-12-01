import {
  Component,
  ElementRef,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  viewChild
} from '@angular/core';

import {
  IshChatService
} from '../../core/services/ish-chat';

import {
  IshActionTarget
} from '../../core/models/ish-chat.model';

import {
  IshNavigationService
} from '../../core/services/ish-navigation';

import {
  Auth
} from '../../core/services/auth';


@Component({

  selector: 'app-ish-assistant',

  standalone: true,

  imports: [],

  providers: [
    IshChatService
  ],

  templateUrl: './ish-assistant.html',

  styleUrl: './ish-assistant.scss'

})
export class IshAssistant {

  private readonly auth =
    inject(Auth);

  private readonly destroyRef =
    inject(DestroyRef);

  private readonly navigationService =
    inject(IshNavigationService);

  readonly chatService =
    inject(IshChatService);

  private destroyed = false;

  private navigationGeneration = 0;


  // ==========================================
  // COMPONENT STATE
  // ==========================================

  readonly isOpen = signal(false);

  readonly draft = signal('');

  readonly navigating =
    this.navigationService.navigating;

  readonly navigationError =
    signal<string | null>(null);

  readonly messages =
    this.chatService.messages;

  readonly responding =
    this.chatService.responding;

  readonly clearing =
    this.chatService.clearing;

  readonly preparingPlan =
    this.chatService.preparingPlan;

  readonly clearError =
    this.chatService.clearError;

  readonly planError =
    this.chatService.planError;

  readonly available =
    this.chatService.available;

  readonly busy = computed(() =>

    this.chatService.busy() ||

    this.navigating()

  );

  readonly messagesContainer =
    viewChild<ElementRef<HTMLDivElement>>(
      'messagesContainer'
    );

  private scrollFrame: number | null = null;


  // ==========================================
  // INTERACTION AVAILABILITY
  // ==========================================

  readonly canInteract = computed(() =>

    this.available() &&

    !this.busy() &&

    this.clearError() === null

  );

  readonly canSend = computed(() =>

    this.canInteract() &&

    this.draft().trim().length > 0 &&

    this.draft().trim().length <= 4000

  );

  readonly canClear = computed(() =>

    this.available() &&

    !this.clearing() &&

    !this.navigating()

  );


  // ==========================================
  // COMPONENT LIFECYCLE
  // ==========================================

  constructor() {

    effect(() => {

      const open = this.isOpen();

      const messages = this.messages();

      const responding = this.responding();

      const clearing = this.clearing();

      const preparingPlan = this.preparingPlan();

      const navigating = this.navigating();

      const clearError = this.clearError();

      const planError = this.planError();

      const navigationError =
        this.navigationError();

      const container =
        this.messagesContainer();

      if (this.scrollFrame !== null) {

        cancelAnimationFrame(
          this.scrollFrame
        );

        this.scrollFrame = null;

      }

      if (
        !this.available() ||
        !open ||
        !container
      ) {

        return;

      }

      void messages;
      void responding;
      void clearing;
      void preparingPlan;
      void navigating;
      void clearError;
      void planError;
      void navigationError;

      this.scrollFrame =
        requestAnimationFrame(() => {

          if (this.destroyed) {
            return;
          }

          const element =
            container.nativeElement;

          element.scrollTop =
            element.scrollHeight;

          this.scrollFrame = null;

        });

    });

    this.destroyRef.onDestroy(() => {

      this.destroyed = true;

      this.navigationGeneration++;

      if (this.scrollFrame !== null) {

        cancelAnimationFrame(
          this.scrollFrame
        );

        this.scrollFrame = null;

      }

    });

  }


  // ==========================================
  // OPEN AND CLOSE ASSISTANT
  // ==========================================

  toggle(): void {

    if (!this.available()) {

      this.close();

      return;

    }

    this.isOpen.update(
      open => !open
    );

  }


  close(): void {

    this.isOpen.set(false);

  }


  // ==========================================
  // SEND MESSAGE
  // ==========================================

  async send(): Promise<void> {

    if (!this.canSend()) {

      return;

    }

    const text =
      this.draft().trim();

    this.draft.set('');

    this.navigationError.set(null);

    await this.chatService.sendMessage(
      text
    );

  }


  // ==========================================
  // SELECT SUGGESTION
  // ==========================================

  selectSuggestion(
    text: string
  ): void {

    if (!this.canInteract()) {

      return;

    }

    this.draft.set(text);

    void this.send();

  }


  // ==========================================
  // PLATFORM NAVIGATION
  // ==========================================

  async navigate(
    target: IshActionTarget
  ): Promise<void> {

    if (
      this.destroyed ||
      !this.canInteract()
    ) {

      return;

    }


    // ========================================
    // CAPTURE CURRENT SESSION
    // ========================================

    const studentId =
      this.auth.currentUser()?.id;

    const sessionGeneration =
      this.auth.getSessionGeneration();

    const navigationGeneration =
      ++this.navigationGeneration;


    // ========================================
    // VALIDATE CURRENT OPERATION
    // ========================================

    const isCurrentNavigation = (): boolean =>

      !this.destroyed &&

      this.available() &&

      this.navigationGeneration ===
        navigationGeneration &&

      this.auth.isCurrentSession(
        sessionGeneration
      ) &&

      this.auth.currentUser()?.id ===
        studentId;


    // ========================================
    // RESET PREVIOUS ERRORS
    // ========================================

    this.navigationError.set(null);

    this.chatService.planError.set(null);


    // ========================================
    // EXECUTE NAVIGATION
    // ========================================

    try {

      const result =
        await this.navigationService.navigate(

          target,

          {

            isCurrent:
              isCurrentNavigation,

            prepareLearningPath:
              () =>
                this.chatService.prepareLearningPath()

          }

        );


      // ======================================
      // IGNORE STALE RESULTS
      // ======================================

      if (!isCurrentNavigation()) {

        return;

      }


      // ======================================
      // HANDLE NAVIGATION RESULT
      // ======================================

      switch (result.status) {

        case 'success':

        case 'already-current':

          this.close();

          return;


        case 'cancelled':

          return;


        case 'preparation-failed':

          if (!this.planError()) {

            this.navigationError.set(

              result.message ??

              'Unable to prepare your learning plan. ' +
              'Please try again.'

            );

          }

          return;


        case 'invalid-target':

        case 'unavailable':

        case 'busy':

        case 'failed':

          this.navigationError.set(

            result.message ??

            'Unable to open that page. ' +
            'Please try again.'

          );

          return;

      }

    } catch {

      if (!isCurrentNavigation()) {

        return;

      }

      this.navigationError.set(

        'Unable to open that page. ' +
        'Please try again.'

      );

    }

  }


  // ==========================================
  // CLEAR CHAT
  // ==========================================

  async clearChat(): Promise<void> {

    if (
      this.destroyed ||
      !this.canClear()
    ) {

      return;

    }

    this.navigationGeneration++;

    this.navigationError.set(null);

    const cleared =
      await this.chatService.clearConversation();

    if (

      cleared &&

      !this.destroyed &&

      this.available()

    ) {

      this.draft.set('');

    }

  }

}