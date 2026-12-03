import { AiRateLimit } from '../../core/services/ai-rate-limit';
import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription, Observable, Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { MatIconModule } from '@angular/material/icon';
import { MarkdownRenderer } from '../../shared/components/markdown-renderer/markdown-renderer';
import { Auth } from '../../core/services/auth';
import { AskIshStream } from '../../core/services/ask-ish-stream';
import { IshNavigationService } from '../../core/services/ish-navigation';
import { IshLearningPlanHandoffService } from '../../core/services/ish-learning-plan-handoff';
import { IshAction, isIshActionTarget } from '../../core/models/ish-chat.model';
import { AskIshService } from '../../core/services/ask-ish';
import {
  AskIshConversation,
  AskIshMessage,
  AskIshChatRequest,
  AskIshChatResponse,
} from '../../core/models/ask-ish.model';

@Component({
  selector: 'app-ask-ish',
  standalone: true,
  imports: [MarkdownRenderer, MatIconModule],
  templateUrl: './ask-ish.html',
  styleUrl: './ask-ish.scss',
})
export class AskIsh {
  private readonly limits = inject(AiRateLimit);
  readonly retrySeconds = computed(() => this.limits.remaining('chat'));
  private readonly auth = inject(Auth);
  private readonly navigation = inject(IshNavigationService);
  private readonly handoff = inject(IshLearningPlanHandoffService);
  readonly navigating = this.navigation.navigating;

  actionsFor(message: AskIshMessage): IshAction[] {
    if (
      message.role !== 'assistant' ||
      message.status !== 'COMPLETED' ||
      !Array.isArray(message.actions)
    )
      return [];
    const result: IshAction[] = [];
    for (const action of message.actions.slice(0, 3)) {
      if (!action || typeof action.label !== 'string' || !isIshActionTarget(action.target))
        continue;
      const label = action.label.trim();
      if (
        !label ||
        label.length > 150 ||
        label.includes('\0') ||
        result.some((a) => a.target === action.target)
      )
        continue;
      result.push({ label, target: action.target });
    }
    return result;
  }

  async openAction(message: AskIshMessage, action: IshAction): Promise<void> {
    const e = this.epoch;
    const conversationId = this.active()?.id;
    const isCurrent = () =>
      this.valid(e) &&
      !!conversationId &&
      this.active()?.id === conversationId &&
      this.ready() &&
      !this.busy() &&
      !this.pending() &&
      !this.blocked() &&
      !this.conversationModal() &&
      this.messages().some(
        (m) =>
          m.id === message.id &&
          m.conversationId === conversationId &&
          this.actionsFor(m).some((a) => a.target === action.target && a.label === action.label),
      );
    if (!isCurrent() || this.navigating()) return;
    this.error.set('');
    const result = await this.navigation.navigate(action.target, {
      isCurrent,
      // Open the blank builder only; persistent plan handoff is not implemented yet.
      prepareLearningPath: async () => {
        if (!isCurrent()) return false;
        this.handoff.clear();
        return true;
      },
    });
    if (isCurrent() && !['success', 'already-current', 'cancelled'].includes(result.status)) {
      this.error.set(result.message ?? 'Unable to open that page. Please try again.');
    }
  }

  private readonly streamingApi = inject(AskIshStream);
  private streamAbort?: AbortController;
  private readonly streamDisplayInterval = 40;
  private readonly streamCharactersPerTick = 4;
  private readonly streamMaxDrainMs = 8000;
  private displayTimer?: ReturnType<typeof setInterval>;
  private displayBuffer = '';
  private terminalResponse?: AskIshChatResponse;
  private displayDone?: () => void;
  readonly conversationModal = signal<'rename' | 'delete' | null>(null);

  private clearDisplay() {
    clearInterval(this.displayTimer);
    this.displayTimer = undefined;
    this.displayBuffer = '';
    this.terminalResponse = undefined;
    const done = this.displayDone;
    this.displayDone = undefined;
    done?.();
  }

  startRename() {
    const conversation = this.active();

    if (!conversation || this.busy() || this.pending()) {
      return;
    }

    this.titleDraft.set(conversation.title);

    this.conversationModal.set('rename');
  }

  startDelete() {
    if (!this.active() || this.busy() || this.pending() || this.blocked()) {
      return;
    }

    this.conversationModal.set('delete');
  }

  closeConversationModal() {
    if (this.busy()) {
      return;
    }

    this.conversationModal.set(null);

    this.titleDraft.set('');
  }

  confirmConversationModal() {
    if (this.conversationModal() === 'rename') {
      this.rename();
    } else if (this.conversationModal() === 'delete') {
      this.remove();
    }
  }

  rename() {
    const conversation = this.active();
    const title = this.titleDraft().trim();

    if (!conversation || this.busy() || this.pending() || !title) {
      return;
    }

    this.run(this.api.renameConversation(conversation.id, title), (response) => {
      this.active.set(response);

      this.closeConversationModal();

      this.loadList();
    });
  }

  remove() {
    const conversation = this.active();

    if (!conversation || this.busy() || this.pending() || this.blocked()) {
      return;
    }

    this.run(this.api.deleteConversation(conversation.id), () => {
      this.closeConversationModal();

      this.newChat();

      this.loadList();
    });
  }

  private applyResponse(r: AskIshChatResponse) {
    this.pending.set(null);
    this.active.set(r.conversation);
    this.messages.update((old) => [
      ...old.filter((m) => m.requestId !== r.userMessage.requestId),
      r.userMessage,
      r.assistantMessage,
    ]);
    this.ready.set(true);
    this.scroll();
  }

  private startDisplay(requestId: string, e: number, controller: AbortController) {
    this.displayTimer = setInterval(() => {
      if (!this.valid(e) || controller.signal.aborted) {
        this.clearDisplay();
        return;
      }
      if (this.displayBuffer) {
        const count = Math.max(
          this.streamCharactersPerTick,
          Math.ceil(
            (this.displayBuffer.length * this.streamDisplayInterval) / this.streamMaxDrainMs,
          ),
        );
        let end = Math.min(count, this.displayBuffer.length);
        const last = this.displayBuffer.charCodeAt(end - 1);
        if (last >= 0xd800 && last <= 0xdbff) {
          if (end < this.displayBuffer.length) end++;
          else if (!this.terminalResponse) end--;
        }
        const text = this.displayBuffer.slice(0, end);
        this.displayBuffer = this.displayBuffer.slice(end);
        this.messages.update((old) =>
          old.map((m) =>
            m.requestId === requestId && m.role === 'assistant'
              ? { ...m, status: 'STREAMING', content: m.content + text }
              : m,
          ),
        );
        this.scroll();
      }
      if (!this.displayBuffer && this.terminalResponse) {
        this.applyResponse(this.terminalResponse);
        this.clearDisplay();
      }
    }, this.streamDisplayInterval);
  }
  readonly stopping = signal(false);
  private readonly api = inject(AskIshService);
  private readonly destroyRef = inject(DestroyRef);
  private requests = new Subscription();
  private listRequest?: Subscription;
  private epoch = 0;
  private session: number | null = null;
  private destroyed = false;
  private frame = 0;
  private copyTimer?: ReturnType<typeof setTimeout>;
  private readonly messagesContainer = viewChild<ElementRef<HTMLElement>>('messagesContainer');
  private readonly messageInput = viewChild<ElementRef<HTMLTextAreaElement>>('messageInput');
  readonly maxMessageLength = this.api.maxMessageLength;
  readonly conversations = signal<AskIshConversation[]>([]);
  readonly active = signal<AskIshConversation | null>(null);
  readonly messages = signal<AskIshMessage[]>([]);
  readonly draft = signal('');
  readonly search = signal('');
  private readonly searchChanges = new Subject<{ query: string; epoch: number }>();
  private requestedSearch: string | null = null;

  updateSearch(value: string): void {
    this.search.set(value);
    const query = value.trim();
    this.searchChanges.next({ query, epoch: this.epoch });
    if (query === this.requestedSearch) return;
    this.listRequest?.unsubscribe();
    this.requestedSearch = null;
    this.conversations.set([]);
    this.hasMore.set(false);
    this.loadingList.set(true);
  }

  clearSearch(): void {
    this.search.set('');
    this.searchChanges.next({ query: '', epoch: this.epoch });
    this.loadList();
  }
  readonly filter = signal<'ACTIVE' | 'ARCHIVED'>('ACTIVE');
  readonly page = signal(0);
  readonly hasMore = signal(false);
  readonly cursor = signal<string | null>(null);
  readonly loadingList = signal(false);
  readonly busy = signal(false);
  readonly responding = signal(false);
  readonly ready = signal(true);
  readonly error = signal('');
  readonly sidebarOpen = signal(false);
  readonly sidebarCollapsed = signal(false);
  readonly copied = signal<string | null>(null);
  readonly pending = signal<AskIshChatRequest | null>(null);
  readonly renameOpen = signal(false);
  readonly titleDraft = signal('');
  readonly sessionAvailable = computed(
    () =>
      this.auth.isLoggedIn() &&
      this.auth.currentUser() !== null &&
      !this.auth.isLoggingOut() &&
      !this.auth.isLoggingIn(),
  );
  readonly blocked = computed(() =>
    this.messages().some((m) => m.status === 'PENDING' || m.status === 'STREAMING'),
  );
  readonly canSend = computed(
    () =>
      !this.retrySeconds() &&
      this.sessionAvailable() &&
      this.ready() &&
      !this.busy() &&
      !this.pending() &&
      !this.blocked() &&
      this.active()?.status !== 'ARCHIVED' &&
      !!this.draft().trim() &&
      this.draft().length <= this.maxMessageLength,
  );
  readonly suggestions = [
    {
      icon: '💻',
      title: 'Learn programming',
      description: 'Understand programming concepts',
      prompt: 'Teach me Java programming from scratch.',
    },
    {
      icon: '📚',
      title: 'Understand a topic',
      description: 'Get a step-by-step explanation',
      prompt: 'Explain a complex topic using simple examples.',
    },
    {
      icon: '🎯',
      title: 'Prepare for an interview',
      description: 'Practice and build confidence',
      prompt: 'Help me prepare for a software engineering interview.',
    },
    {
      icon: '🚀',
      title: 'Build my career',
      description: 'Create a personalized learning roadmap',
      prompt: 'I want to become an AI engineer.',
    },
  ];
  constructor() {
    const searchSubscription = this.searchChanges
      .pipe(
        distinctUntilChanged((a, b) => a.query === b.query && a.epoch === b.epoch),
        debounceTime(350),
      )
      .subscribe(({ query, epoch }) => {
        if (this.valid(epoch) && query === this.search().trim() && query !== this.requestedSearch)
          this.loadList();
      });
    this.destroyRef.onDestroy(() => searchSubscription.unsubscribe());
    effect(() => {
      const s = this.sessionAvailable() ? this.auth.getSessionGeneration() : null;
      untracked(() => {
        if (s !== this.session) {
          this.reset();
          this.session = s;
          if (s !== null) this.loadList();
        }
      });
    });
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.reset();
    });
  }
  private reset() {
    this.epoch++;
    this.requestedSearch = null;
    this.clearDisplay();
    this.conversationModal.set(null);
    this.streamAbort?.abort();
    this.streamAbort = undefined;
    this.stopping.set(false);
    this.requests.unsubscribe();
    this.requests = new Subscription();
    this.listRequest?.unsubscribe();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.copyTimer);
    this.active.set(null);
    this.messages.set([]);
    this.conversations.set([]);
    this.pending.set(null);
    this.draft.set('');
    this.search.set('');
    this.filter.set('ACTIVE');
    this.page.set(0);
    this.hasMore.set(false);
    this.cursor.set(null);
    this.loadingList.set(false);
    this.busy.set(false);
    this.responding.set(false);
    this.ready.set(true);
    this.error.set('');
    this.copied.set(null);
    this.sidebarOpen.set(false);
    this.sidebarCollapsed.set(false);
    this.renameOpen.set(false);
    this.titleDraft.set('');
  }
  private valid(e: number) {
    return (
      !this.destroyed &&
      e === this.epoch &&
      this.sessionAvailable() &&
      this.session === this.auth.getSessionGeneration()
    );
  }
  private report(err: unknown) {
    this.error.set(
      err instanceof HttpErrorResponse
        ? `Request failed (${err.status}). Please retry or reload the conversation.`
        : 'Request failed. Please try again.',
    );
  }
  loadList(more = false) {
    if (!this.sessionAvailable()) return;
    this.requestedSearch = this.search().trim();
    this.listRequest?.unsubscribe();
    const e = this.epoch;
    const page = more ? this.page() + 1 : 0;
    this.loadingList.set(true);
    if (!more) {
      this.conversations.set([]);
      this.hasMore.set(false);
    }
    this.listRequest = this.api
      .listConversations({ status: this.filter(), search: this.search().trim(), page })
      .subscribe({
        next: (r) => {
          if (!this.valid(e)) return;
          this.conversations.update((old) =>
            more
              ? [...old, ...r.conversations.filter((c) => !old.some((x) => x.id === c.id))]
              : [...r.conversations],
          );
          this.page.set(r.page);
          this.hasMore.set(r.hasNext);
          this.loadingList.set(false);
        },
        error: (err) => {
          if (this.valid(e)) {
            this.loadingList.set(false);
            this.report(err);
          }
        },
      });
  }
  setFilter(value: 'ACTIVE' | 'ARCHIVED') {
    this.filter.set(value);
    this.loadList();
  }
  private run<T>(source: Observable<T>, success: (value: T) => void, failure?: () => void) {
    const e = this.epoch;
    this.busy.set(true);
    this.error.set('');
    this.requests.add(
      source.subscribe({
        next: (value) => {
          if (this.valid(e)) {
            this.busy.set(false);
            success(value);
          }
        },
        error: (err) => {
          if (this.valid(e)) {
            this.busy.set(false);
            this.responding.set(false);
            failure?.();
            this.report(err);
          }
        },
      }),
    );
  }
  newChat() {
    if (this.busy() || this.pending() || !this.sessionAvailable()) return;
    this.active.set(null);
    this.messages.set([]);
    this.conversationModal.set(null);
    this.cursor.set(null);
    this.draft.set('');
    this.ready.set(true);
    this.error.set('');
    this.renameOpen.set(false);
    this.sidebarOpen.set(false);
  }
  selectChat(c: AskIshConversation) {
    if (this.busy() || this.pending()) return;
    this.active.set(c);
    this.messages.set([]);
    this.cursor.set(null);
    this.draft.set('');
    this.conversationModal.set(null);
    this.renameOpen.set(false);
    this.sidebarOpen.set(false);
    this.reload();
  }
  reload() {
    const c = this.active();
    if (!c || this.busy() || this.pending()) return;
    this.ready.set(false);
    this.run(this.api.getConversationHistory(c.id), (r) => {
      this.active.set(r.conversation);
      this.messages.set([...r.messages]);
      this.cursor.set(r.nextBeforeSequence);
      this.ready.set(true);
      this.scroll();
    });
  }
  older() {
    const c = this.active(),
      cursor = this.cursor();
    if (!c || !cursor || this.busy() || this.pending()) return;
    const el = this.messagesContainer()?.nativeElement;
    const height = el?.scrollHeight ?? 0;
    const top = el?.scrollTop ?? 0;
    this.run(this.api.getConversationHistory(c.id, cursor), (r) => {
      this.messages.update((old) => [
        ...r.messages.filter((m) => !old.some((x) => x.id === m.id)),
        ...old,
      ]);
      this.cursor.set(r.nextBeforeSequence);
      const e = this.epoch;
      cancelAnimationFrame(this.frame);
      this.frame = requestAnimationFrame(() => {
        if (el && this.valid(e)) el.scrollTop = top + el.scrollHeight - height;
      });
    });
  }
  sendMessage() {
    if (!this.canSend()) return;
    this.pending.set(this.api.createMessageRequest(this.active()?.id ?? null, this.draft()));
    this.draft.set('');
    this.resetMessageInputHeight();
    this.retrySend();
  }
  async retrySend() {
    const p = this.pending();
    if (!p || this.busy() || !this.sessionAvailable() || this.retrySeconds()) return;
    const e = this.epoch,
      controller = new AbortController();
    this.streamAbort = controller;
    this.busy.set(true);
    this.responding.set(true);
    this.error.set('');
    this.scroll();
    let started = false;
    this.clearDisplay();
    this.startDisplay(p.requestId, e, controller);
    try {
      await this.streamingApi.stream(p, controller.signal, (event) => {
        if (!this.valid(e) || controller.signal.aborted) {
          controller.abort();
          return;
        }
        if (event.type === 'heartbeat') return;
        if (event.type === 'delta') {
          if (!started || typeof event.text !== 'string') throw new Error('Unexpected delta');
          this.displayBuffer += event.text;
          return;
        }
        const r = event.response;
        if (
          !r ||
          r.userMessage.requestId !== p.requestId ||
          r.assistantMessage.requestId !== p.requestId
        )
          throw new Error('Invalid response');
        if (event.type === 'started') {
          started = true;
          this.applyResponse(r);
          this.loadList();
        } else {
          const visible =
            this.messages().find((m) => m.requestId === p.requestId && m.role === 'assistant')
              ?.content ?? '';
          const finalText = r.assistantMessage.content;
          if (event.type === 'completed' && started && finalText.startsWith(visible)) {
            this.displayBuffer = finalText.slice(visible.length);
            this.terminalResponse = r;
          } else {
            this.clearDisplay();
            this.applyResponse(r);
          }
        }
      });
      if (this.valid(e) && !controller.signal.aborted && this.terminalResponse) {
        await new Promise<void>((resolve) => {
          this.displayDone = resolve;
        });
      }
    } catch (err) {
      if (this.valid(e) && !controller.signal.aborted)
        this.error.set(err instanceof Error ? err.message : 'Streaming interrupted.');
    } finally {
      if (this.valid(e) && this.streamAbort === controller) {
        this.clearDisplay();
        if (!this.stopping()) {
          this.busy.set(false);
          this.responding.set(false);
          this.streamAbort = undefined;
          this.loadList();
        }
      }
    }
  }
  stopGenerating() {
    const c = this.active(),
      m = this.messages().find(
        (m) => m.role === 'assistant' && (m.status === 'PENDING' || m.status === 'STREAMING'),
      );
    if (!c || !m || !this.responding() || this.stopping()) return;
    if (this.terminalResponse) {
      this.applyResponse(this.terminalResponse);
      this.clearDisplay();
      return;
    }
    const e = this.epoch,
      controller = this.streamAbort;
    this.stopping.set(true);
    this.requests.add(
      this.api.stopGeneration(c.id, m.requestId).subscribe({
        next: (r) => {
          if (!this.valid(e) || this.streamAbort !== controller) return;
          controller?.abort();
          this.clearDisplay();
          this.applyResponse(r);
          this.streamAbort = undefined;
          this.stopping.set(false);
          this.busy.set(false);
          this.responding.set(false);
          this.loadList();
        },
        error: (err) => {
          if (this.valid(e) && this.streamAbort === controller) {
            this.stopping.set(false);
            this.report(err);
            if (!this.displayTimer) {
              this.streamAbort = undefined;
              this.busy.set(false);
              this.responding.set(false);
            }
          }
        },
      }),
    );
  }
  discardPending() {
    if (this.busy()) return;
    const p = this.pending();
    if (p) {
      this.draft.set(p.message);
      this.pending.set(null);
      this.loadList();
    }
  }
  archive() {
    const c = this.active();
    if (!c || this.busy() || this.pending() || this.blocked()) return;
    this.run(
      c.status === 'ARCHIVED'
        ? this.api.unarchiveConversation(c.id)
        : this.api.archiveConversation(c.id),
      (r) => {
        this.active.set(r);
        this.loadList();
      },
    );
  }
  private resetMessageInputHeight(): void {
    const input = this.messageInput()?.nativeElement;
    if (input) {
      input.style.removeProperty('height');
      input.scrollTop = 0;
    }
  }

  updateDraft(event: Event) {
    this.draft.set((event.target as HTMLTextAreaElement).value);
    const el = this.messageInput()?.nativeElement;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
    }
  }
  handleInputKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      this.sendMessage();
    }
  }
  selectSuggestion(prompt: string) {
    this.draft.set(prompt);
    this.sendMessage();
  }
  async copyMessage(m: AskIshMessage) {
    const e = this.epoch;
    try {
      await navigator.clipboard.writeText(m.content);
      if (this.valid(e)) {
        this.copied.set(m.id);
        clearTimeout(this.copyTimer);
        this.copyTimer = setTimeout(() => this.copied.set(null), 2000);
      }
    } catch (err) {
      if (this.valid(e)) this.report(err);
    }
  }
  private scroll() {
    const e = this.epoch;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      const el = this.messagesContainer()?.nativeElement;
      if (el && this.valid(e)) el.scrollTop = el.scrollHeight;
    });
  }
}
