import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  effect,
  input,
  output,
  viewChild
} from '@angular/core';

import * as monaco from 'monaco-editor';

export type CodeLanguage =
  | 'java'
  | 'python'
  | 'javascript'
  | 'typescript'
  | 'sql'
  | 'plaintext';

@Component({
  selector: 'app-monaco-workspace',
  standalone: true,
  templateUrl: './monaco-workspace.html',
  styleUrl: './monaco-workspace.scss'
})
export class MonacoWorkspace
  implements AfterViewInit, OnDestroy {

  // ==================================================
  // EDITOR HOST
  // ==================================================

  private readonly editorHost =
    viewChild.required<ElementRef<HTMLDivElement>>(
      'editorHost'
    );

  // ==================================================
  // PUBLIC INPUTS
  // ==================================================

  readonly code = input<string>('');

  readonly language = input<CodeLanguage>('java');

  readonly editable = input<boolean>(false);

  readonly highlightedLine =
    input<number | null>(null);

  // ==================================================
  // PUBLIC OUTPUTS
  // ==================================================

  readonly codeChanged = output<string>();

  // ==================================================
  // MONACO RESOURCES
  // ==================================================

  private editor:
    monaco.editor.IStandaloneCodeEditor | null = null;

  private model:
    monaco.editor.ITextModel | null = null;

  private decorations:
    monaco.editor.IEditorDecorationsCollection | null = null;

  private contentChangeListener:
    monaco.IDisposable | null = null;

  private resizeObserver:
    ResizeObserver | null = null;

  // ==================================================
  // INTERNAL STATE
  // ==================================================

  private applyingExternalValue = false;

  private lastRevealedLine: number | null = null;

  private destroyed = false;

  private layoutFrame: number | null = null;

  // ==================================================
  // REACTIVE SYNCHRONIZATION
  // ==================================================

  constructor() {

    // Synchronize external code updates.
    effect(() => {

      const nextCode = this.code();

      const editable = this.editable();

      this.updateEditorCode(
        nextCode,
        editable
      );
    });

    // Synchronize programming language.
    effect(() => {

      const language = this.language();

      const model = this.model;

      if (
        model &&
        !model.isDisposed() &&
        model.getLanguageId() !== language
      ) {

        monaco.editor.setModelLanguage(
          model,
          language
        );
      }
    });

    // Synchronize teaching and practice modes.
    effect(() => {

      const editable = this.editable();

      this.editor?.updateOptions({

        readOnly: !editable,

        domReadOnly: !editable,

        renderLineHighlight:
          editable ? 'all' : 'none',

        quickSuggestions: editable,

        suggestOnTriggerCharacters: editable
      });

      if (editable) {

        this.clearHighlight();
      }
    });

    // Synchronize teacher line highlighting.
    effect(() => {

      const line = this.highlightedLine();

      const editable = this.editable();

      // Track code changes because Ish may be
      // progressively typing a new line.
      this.code();

      this.highlightLine(
        editable ? null : line
      );
    });
  }

  // ==================================================
  // INITIALIZE MONACO
  // ==================================================

  ngAfterViewInit(): void {

    if (this.destroyed || this.editor) {
      return;
    }

    const host =
      this.editorHost().nativeElement;

    // Explicitly create and own the Monaco model.
    // This allows us to dispose it when leaving
    // the workspace.

    this.model = monaco.editor.createModel(

      this.code(),

      this.language()
    );

    this.editor = monaco.editor.create(
      host,
      {
        model: this.model,

        theme: 'vs-dark',

        automaticLayout: false,

        readOnly: !this.editable(),

        domReadOnly: !this.editable(),

        fontSize: 14,

        lineHeight: 23,

        minimap: {
          enabled: false
        },

        scrollBeyondLastLine: false,

        wordWrap: 'on',

        lineNumbers: 'on',

        glyphMargin: true,

        folding: true,

        renderLineHighlight:
          this.editable() ? 'all' : 'none',

        padding: {
          top: 16,
          bottom: 16
        },

        tabSize: 2,

        cursorBlinking: 'smooth',

        smoothScrolling: true,

        quickSuggestions: this.editable(),

        suggestOnTriggerCharacters:
          this.editable(),

        contextmenu: true,

        accessibilitySupport: 'auto',

        ariaLabel: this.editable()
          ? 'Student practice code editor'
          : 'AI teacher code demonstration'
      }
    );

    // ================================================
    // TEACHER LINE DECORATIONS
    // ================================================

    this.decorations =
      this.editor.createDecorationsCollection();

    // ================================================
    // STUDENT EDIT LISTENER
    // ================================================

    this.contentChangeListener =
      this.editor.onDidChangeModelContent(() => {

        if (
          this.destroyed ||
          this.applyingExternalValue ||
          !this.editable() ||
          !this.editor
        ) {
          return;
        }

        const nextCode =
          this.editor.getValue();

        // Avoid emitting unchanged values.
        if (nextCode === this.code()) {
          return;
        }

        this.codeChanged.emit(nextCode);
      });

    // ================================================
    // RESPONSIVE EDITOR LAYOUT
    // ================================================

    this.initializeResizeObserver();

    // ================================================
    // INITIAL TEACHER HIGHLIGHT
    // ================================================

    this.highlightLine(

      this.editable()
        ? null
        : this.highlightedLine()
    );

    this.scheduleLayout();
  }

  // ==================================================
  // SYNCHRONIZE EXTERNAL CODE
  // ==================================================

  private updateEditorCode(
    nextCode: string,
    editable: boolean
  ): void {

    const editor = this.editor;

    const model = this.model;

    if (
      this.destroyed ||
      !editor ||
      !model ||
      model.isDisposed()
    ) {
      return;
    }

    // Normalize line endings to match the model.
    const normalizedCode = nextCode.replace(
      /\r\n|\r|\n/g,
      model.getEOL()
    );

    const currentCode = model.getValue();

    // Most student input updates return through
    // Angular with exactly the same value.
    //
    // Do not replace the Monaco model in that case.
    // This preserves cursor position and undo history.

    if (currentCode === normalizedCode) {
      return;
    }

    this.applyingExternalValue = true;

    try {

      if (editable) {

        // ============================================
        // STUDENT PRACTICE EXTERNAL UPDATE
        // ============================================

        // Used for Reset Code or another intentional
        // external replacement.
        //
        // setValue replaces the practice document and
        // resets its previous undo history.

        model.setValue(normalizedCode);

        editor.setPosition({
          lineNumber: 1,
          column: 1
        });

        editor.setScrollTop(0);

        editor.setScrollLeft(0);

        this.clearHighlight();

      } else {

        // ============================================
        // TEACHER PROGRESSIVE CODE UPDATE
        // ============================================

        if (
          normalizedCode.startsWith(currentCode)
        ) {

          // Ish is progressively appending code.

          const appendedText =
            normalizedCode.slice(
              currentCode.length
            );

          const lastLine =
            model.getLineCount();

          const lastColumn =
            model.getLineMaxColumn(lastLine);

          model.applyEdits([
            {
              range: new monaco.Range(

                lastLine,

                lastColumn,

                lastLine,

                lastColumn
              ),

              text: appendedText
            }
          ]);

        } else {

          // Teacher restarted, changed steps,
          // or restored a teaching checkpoint.

          model.setValue(normalizedCode);

          this.lastRevealedLine = null;
        }
      }

    } finally {

      this.applyingExternalValue = false;
    }

    // Refresh the highlight after code changes.
    this.highlightLine(

      editable
        ? null
        : this.highlightedLine()
    );
  }

  // ==================================================
  // TEACHER LINE HIGHLIGHTING
  // ==================================================

  private highlightLine(
    line: number | null
  ): void {

    const editor = this.editor;

    const model = this.model;

    const decorations = this.decorations;

    if (
      this.destroyed ||
      !editor ||
      !model ||
      model.isDisposed() ||
      !decorations
    ) {
      return;
    }

    // Student practice never receives teacher
    // line highlighting.

    if (this.editable()) {

      this.clearHighlight();

      return;
    }

    // Validate the requested line.

    if (
      line === null ||
      !Number.isInteger(line) ||
      line < 1 ||
      line > model.getLineCount()
    ) {

      this.clearHighlight();

      return;
    }

    // ================================================
    // APPLY ACTIVE LINE DECORATION
    // ================================================

    decorations.set([
      {
        range: new monaco.Range(

          line,

          1,

          line,

          model.getLineMaxColumn(line)
        ),

        options: {

          isWholeLine: true,

          className: 'ai-highlighted-line',

          glyphMarginClassName:
            'ai-highlight-glyph',

          overviewRuler: {

            color: '#a78bfa',

            position:
              monaco.editor.OverviewRulerLane.Full
          }
        }
      }
    ]);

    // ================================================
    // FOLLOW THE TEACHER'S CURRENT LINE
    // ================================================

    if (this.lastRevealedLine !== line) {

      editor.revealLineInCenterIfOutsideViewport(

        line,

        monaco.editor.ScrollType.Smooth
      );

      this.lastRevealedLine = line;
    }
  }

  // ==================================================
  // CLEAR TEACHER HIGHLIGHT
  // ==================================================

  private clearHighlight(): void {

    this.decorations?.clear();

    this.lastRevealedLine = null;
  }

  // ==================================================
  // RESIZE OBSERVER
  // ==================================================

  private initializeResizeObserver(): void {

    if (
      this.destroyed ||
      typeof ResizeObserver === 'undefined'
    ) {
      return;
    }

    this.resizeObserver?.disconnect();

    this.resizeObserver =
      new ResizeObserver(() => {

        this.scheduleLayout();
      });

    this.resizeObserver.observe(

      this.editorHost().nativeElement
    );
  }

  // ==================================================
  // SCHEDULE EDITOR LAYOUT
  // ==================================================

  private scheduleLayout(): void {

    if (
      this.destroyed ||
      !this.editor ||
      typeof requestAnimationFrame === 'undefined'
    ) {
      return;
    }

    // Multiple resize events during splitter movement
    // are combined into a single layout per frame.

    if (this.layoutFrame !== null) {
      return;
    }

    this.layoutFrame =
      requestAnimationFrame(() => {

        this.layoutFrame = null;

        this.updateEditorLayout();
      });
  }

  // ==================================================
  // UPDATE EDITOR DIMENSIONS
  // ==================================================

  private updateEditorLayout(): void {

    const editor = this.editor;

    if (
      this.destroyed ||
      !editor
    ) {
      return;
    }

    const host =
      this.editorHost().nativeElement;

    const width = host.clientWidth;

    const height = host.clientHeight;

    // Do not layout a hidden or collapsed workspace.

    if (
      width <= 0 ||
      height <= 0
    ) {
      return;
    }

    const currentLayout =
      editor.getLayoutInfo();

    if (
      currentLayout.width === width &&
      currentLayout.height === height
    ) {
      return;
    }

    editor.layout({
      width,
      height
    });
  }

  // ==================================================
  // CLEANUP
  // ==================================================

  ngOnDestroy(): void {

    this.destroyed = true;

    // Cancel pending layout work.

    if (this.layoutFrame !== null) {

      cancelAnimationFrame(
        this.layoutFrame
      );

      this.layoutFrame = null;
    }

    // Stop observing the editor container.

    this.resizeObserver?.disconnect();

    this.resizeObserver = null;

    // Dispose the student content listener.

    this.contentChangeListener?.dispose();

    this.contentChangeListener = null;

    // Remove teacher decorations.

    this.decorations?.clear();

    this.decorations = null;

    // Dispose the editor instance.

    this.editor?.dispose();

    this.editor = null;

    // Dispose the explicitly owned Monaco model.

    if (
      this.model &&
      !this.model.isDisposed()
    ) {

      this.model.dispose();
    }

    this.model = null;

    this.lastRevealedLine = null;

    this.applyingExternalValue = false;
  }
}