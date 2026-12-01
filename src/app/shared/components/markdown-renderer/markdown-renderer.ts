
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Renderer2,
  effect,
  inject,
  input,
  signal,
  viewChild
} from '@angular/core';

import {
  MarkdownComponent
} from 'ngx-markdown';


@Component({

  selector: 'app-markdown-renderer',

  standalone: true,

  imports: [

    MarkdownComponent

  ],

  templateUrl: './markdown-renderer.html',

  styleUrl: './markdown-renderer.scss',

  changeDetection: ChangeDetectionStrategy.OnPush,

  host: {

    '(click)': 'onRendererClick($event)'

  }

})
export class MarkdownRenderer {

  // ==========================================
  // DEPENDENCIES
  // ==========================================

  private readonly renderer =
    inject(Renderer2);

  private readonly destroyRef =
    inject(DestroyRef);


  // ==========================================
  // CONFIGURATION
  // ==========================================

  private readonly copyFeedbackDuration =
    2000;
  
  private readonly renderInterval =
  50;


  
// ==========================================
// MARKDOWN CONTENT
// ==========================================

readonly content = input<string>('');


readonly streaming = input<boolean>(false);


protected readonly renderedContent =
  signal<string>('');


private pendingContent = '';


private renderTimer:
  ReturnType<typeof setTimeout> | null =
  null;


  private readonly markdownContainer =
    viewChild<ElementRef<HTMLElement>>(
      'markdownContainer'
    );


  private readonly copyTargets =
    new WeakMap<HTMLButtonElement, HTMLElement>();

  private readonly enhancedBlocks =
    new WeakSet<HTMLElement>();

  private readonly copyTimers =
    new Map<
      HTMLButtonElement,
      ReturnType<typeof setTimeout>
    >();

  private readonly pendingCopies =
    new WeakSet<HTMLButtonElement>();

  private destroyed = false;



  private readonly languageLabels:
    Readonly<Record<string, string>> = {

    java: 'Java',

    javascript: 'JavaScript',
    js: 'JavaScript',

    typescript: 'TypeScript',
    ts: 'TypeScript',

    python: 'Python',
    py: 'Python',

    sql: 'SQL',
    plsql: 'PL/SQL',

    html: 'HTML',
    markup: 'HTML / XML',
    xml: 'XML',
    svg: 'SVG',

    css: 'CSS',
    scss: 'SCSS',
    sass: 'Sass',

    json: 'JSON',

    bash: 'Bash',
    shell: 'Shell',
    sh: 'Shell',
    zsh: 'Zsh',

    yaml: 'YAML',
    yml: 'YAML',

    c: 'C',

    cpp: 'C++',
    'c++': 'C++',

    csharp: 'C#',
    cs: 'C#',
    dotnet: '.NET',

    go: 'Go',
    golang: 'Go',

    rust: 'Rust',

    kotlin: 'Kotlin',
    kt: 'Kotlin',

    swift: 'Swift',

    ruby: 'Ruby',

    php: 'PHP',

    docker: 'Docker',
    dockerfile: 'Dockerfile',

    markdown: 'Markdown',
    md: 'Markdown',

    plaintext: 'Plain text',
    plain: 'Plain text',
    text: 'Plain text',
    txt: 'Plain text',
    none: 'Plain text'

  };


constructor() {

  effect(() => {

    const latestContent =
      this.content();

    const isStreaming =
      this.streaming();

    if (this.destroyed) {

      return;

    }

    this.pendingContent =
      latestContent;

    if (!isStreaming) {

      this.clearRenderTimer();

      this.flushPendingContent();

      return;

    }

    this.scheduleContentRender();

  });


  this.destroyRef.onDestroy(() => {

    this.destroyed = true;

    this.clearRenderTimer();

    this.clearAllCopyTimers();

    this.pendingContent = '';

  });

}


// ==========================================
// SCHEDULE CONTENT RENDER
// ==========================================

private scheduleContentRender(): void {

  if (

    this.destroyed ||

    this.renderTimer !== null

  ) {

    return;

  }

  this.renderTimer = setTimeout(() => {

    this.renderTimer = null;

    if (this.destroyed) {

      return;

    }

    this.flushPendingContent();

  }, this.renderInterval);

}


// ==========================================
// FLUSH PENDING MARKDOWN CONTENT
// ==========================================

private flushPendingContent(): void {

  if (this.destroyed) {

    return;

  }

  this.renderedContent.set(
    this.pendingContent
  );

}


// ==========================================
// CLEAR STREAMING RENDER TIMER
// ==========================================

private clearRenderTimer(): void {

  if (this.renderTimer === null) {

    return;

  }

  clearTimeout(
    this.renderTimer
  );

  this.renderTimer = null;

}





  protected onMarkdownReady(): void {

    if (this.destroyed) {

      return;

    }

    this.cleanupDetachedButtons();

    this.enhanceCodeBlocks();

  }



  protected onRendererClick(
    event: MouseEvent
  ): void {

    if (this.destroyed) {

      return;

    }

    const target = event.target;

    if (!(target instanceof Element)) {

      return;

    }

    const button =
      target.closest<HTMLButtonElement>(
        'button.ish-code-copy-button'
      );

    if (!button) {

      return;

    }

    const codeElement =
      this.copyTargets.get(button);

    if (!codeElement) {

      return;

    }

    if (!this.isButtonActive(button)) {

      return;

    }

    event.preventDefault();

    void this.copyCode(
      button,
      codeElement
    );

  }

  private enhanceCodeBlocks(): void {

    const container =
      this.markdownContainer()?.nativeElement;

    if (!container) {

      return;

    }

    const codeBlocks =
      container.querySelectorAll<HTMLElement>(
        'pre > code'
      );

    codeBlocks.forEach(codeBlock => {

      const preElement =
        codeBlock.parentElement;

      if (!preElement) {

        return;

      }

      const parent =
        preElement.parentElement;

      if (!parent) {

        return;

      }


      if (
        this.enhancedBlocks.has(preElement)
      ) {

        return;

      }

      const language =
        this.detectLanguage(
          codeBlock,
          preElement
        );

      const languageLabel =
        this.resolveLanguageLabel(language);



      const wrapper =
        this.renderer.createElement(
          'div'
        ) as HTMLElement;

      this.renderer.addClass(
        wrapper,
        'ish-code-wrapper'
      );

      this.renderer.setAttribute(
        wrapper,
        'data-language',
        language
      );


      const header =
        this.renderer.createElement(
          'div'
        ) as HTMLElement;

      this.renderer.addClass(
        header,
        'ish-code-header'
      );

      const label =
        this.renderer.createElement(
          'span'
        ) as HTMLElement;

      this.renderer.addClass(
        label,
        'ish-code-language'
      );

      this.renderer.appendChild(
        label,
        this.renderer.createText(
          languageLabel
        )
      );

      this.renderer.appendChild(
        header,
        label
      );

      const copyButton =
        this.createCopyButton(
          codeBlock,
          languageLabel
        );

      this.renderer.appendChild(
        header,
        copyButton
      );

      this.renderer.addClass(
        preElement,
        'ish-code-block'
      );

      this.renderer.setAttribute(
        preElement,
        'data-ish-enhanced',
        'true'
      );


      this.renderer.insertBefore(
        parent,
        wrapper,
        preElement
      );

      this.renderer.appendChild(
        wrapper,
        header
      );

      this.renderer.appendChild(
        wrapper,
        preElement
      );

      this.enhancedBlocks.add(
        preElement
      );

    });

  }

  private createCopyButton(
    codeElement: HTMLElement,
    languageLabel: string
  ): HTMLButtonElement {

    const button =
      this.renderer.createElement(
        'button'
      ) as HTMLButtonElement;

    this.renderer.addClass(
      button,
      'ish-code-copy-button'
    );

    this.renderer.setAttribute(
      button,
      'type',
      'button'
    );

    this.renderer.setAttribute(
      button,
      'aria-label',
      `Copy ${languageLabel} code`
    );

    this.renderer.setAttribute(
      button,
      'title',
      `Copy ${languageLabel} code`
    );

    const buttonText =
      this.renderer.createElement(
        'span'
      ) as HTMLElement;

    this.renderer.addClass(
      buttonText,
      'ish-code-copy-text'
    );

    this.renderer.setAttribute(
      buttonText,
      'aria-live',
      'polite'
    );

    this.renderer.appendChild(
      buttonText,
      this.renderer.createText(
        'Copy code'
      )
    );

    this.renderer.appendChild(
      button,
      buttonText
    );

    this.copyTargets.set(
      button,
      codeElement
    );

    return button;

  }


  private async copyCode(
    button: HTMLButtonElement,
    codeElement: HTMLElement
  ): Promise<void> {

    if (
      this.destroyed ||
      !this.isButtonActive(button) ||
      this.pendingCopies.has(button)
    ) {

      return;

    }

    const code =
      codeElement.textContent ?? '';

    if (!code.trim()) {

      this.showCopyFeedback(
        button,
        'No code',
        'error'
      );

      return;

    }

    this.clearCopyTimer(button);

    this.pendingCopies.add(button);

    this.setCopyButtonState(
      button,
      'Copying...',
      'copying'
    );

    try {

      if (
        typeof navigator === 'undefined' ||
        !navigator.clipboard ||
        typeof navigator.clipboard.writeText
          !== 'function'
      ) {

        throw new Error(
          'Clipboard API is unavailable.'
        );

      }

      await navigator.clipboard.writeText(
        code
      );

      if (
        this.destroyed ||
        !this.isButtonActive(button)
      ) {

        return;

      }

      this.showCopyFeedback(
        button,
        'Copied!',
        'success'
      );

    } catch {

      if (
        this.destroyed ||
        !this.isButtonActive(button)
      ) {

        return;

      }

      this.showCopyFeedback(
        button,
        'Copy failed',
        'error'
      );

    } finally {

      this.pendingCopies.delete(button);

    }

  }


  private setCopyButtonState(
    button: HTMLButtonElement,
    text: string,
    state: 'idle' | 'copying' | 'success' | 'error'
  ): void {

    const textElement =
      button.querySelector<HTMLElement>(
        '.ish-code-copy-text'
      );

    if (textElement) {

      this.renderer.setProperty(
        textElement,
        'textContent',
        text
      );

    }

    this.renderer.removeClass(
      button,
      'is-copied'
    );

    this.renderer.removeClass(
      button,
      'is-copy-error'
    );

    this.renderer.removeClass(
      button,
      'is-copying'
    );

    this.renderer.setProperty(
      button,
      'disabled',
      state === 'copying'
    );

    if (state === 'success') {

      this.renderer.addClass(
        button,
        'is-copied'
      );

    }

    if (state === 'error') {

      this.renderer.addClass(
        button,
        'is-copy-error'
      );

    }

    if (state === 'copying') {

      this.renderer.addClass(
        button,
        'is-copying'
      );

    }

  }


  private showCopyFeedback(
    button: HTMLButtonElement,
    text: string,
    state: 'success' | 'error'
  ): void {

    if (
      this.destroyed ||
      !this.isButtonActive(button)
    ) {

      return;

    }

    this.clearCopyTimer(button);

    this.setCopyButtonState(
      button,
      text,
      state
    );

    const timer = setTimeout(() => {

      this.copyTimers.delete(button);

      if (
        this.destroyed ||
        !this.isButtonActive(button)
      ) {

        return;

      }

      this.setCopyButtonState(
        button,
        'Copy code',
        'idle'
      );

    }, this.copyFeedbackDuration);

    this.copyTimers.set(
      button,
      timer
    );

  }



  private isButtonActive(
    button: HTMLButtonElement
  ): boolean {

    const container =
      this.markdownContainer()?.nativeElement;

    const codeElement =
      this.copyTargets.get(button);

    return Boolean(

      container &&

      codeElement &&

      container.contains(button) &&

      container.contains(codeElement)

    );

  }


  private clearCopyTimer(
    button: HTMLButtonElement
  ): void {

    const timer =
      this.copyTimers.get(button);

    if (timer !== undefined) {

      clearTimeout(timer);

      this.copyTimers.delete(button);

    }

  }


  private cleanupDetachedButtons(): void {

    for (
      const button of this.copyTimers.keys()
    ) {

      if (!this.isButtonActive(button)) {

        this.clearCopyTimer(button);

      }

    }

  }


  private clearAllCopyTimers(): void {

    for (
      const timer of this.copyTimers.values()
    ) {

      clearTimeout(timer);

    }

    this.copyTimers.clear();

  }

  private detectLanguage(
    codeElement: HTMLElement,
    preElement: HTMLElement
  ): string {

    const elements = [

      codeElement,
      preElement

    ];

    for (const element of elements) {

      for (
        const className of Array.from(
          element.classList
        )
      ) {

        const match =
          /^(?:language|lang)-([a-z0-9_+#.-]{1,40})$/i
            .exec(className);

        if (match) {

          return match[1].toLowerCase();

        }

      }

    }

    return 'plaintext';

  }


  private resolveLanguageLabel(
    language: string
  ): string {

    if (
      Object.prototype.hasOwnProperty.call(
        this.languageLabels,
        language
      )
    ) {
      return this.languageLabels[language];
    }
    return language.toUpperCase();
  }
}
