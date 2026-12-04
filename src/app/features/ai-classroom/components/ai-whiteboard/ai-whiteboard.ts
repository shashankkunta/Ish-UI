import { Component, computed, input, signal } from '@angular/core';

import { WhiteboardAction } from '../../../../core/services/lesson-whiteboard-api';

export type WhiteboardPlaybackStatus = 'idle' | 'teaching' | 'paused' | 'answering';

export interface WhiteboardElement {
  id: string;

  type:
    'WRITE_TEXT' | 'WRITE_EQUATION' | 'DRAW_RECTANGLE' | 'DRAW_CIRCLE' | 'DRAW_ARROW' | 'DRAW_LINE';

  content: string;
  lines: string[];

  x: number;
  y: number;

  endX: number;
  endY: number;

  width: number;
  height: number;

  color: string;

  sentenceIndex: number;
  active: boolean;
}

@Component({
  selector: 'app-ai-whiteboard',
  standalone: true,
  imports: [],
  templateUrl: './ai-whiteboard.html',
  styleUrl: './ai-whiteboard.scss',
})
export class AiWhiteboard {
  readonly scienceOpen = signal(false);
  readonly followTeacher = signal(true);
  readonly studentMass = signal(5);
  readonly studentForce = signal(20);
  readonly teacherForceLab = computed(() => {
    let result: { mass: number; force: number } | null = null;
    for (const action of this.orderedActions()) {
      if (action.sentenceIndex > this.sentenceIndex()) break;
      if (action.actionType === 'CLEAR') result = null;
      if (action.actionType === 'SET_FORCE_LAB' && /^\d{1,2},\d{1,2}$/.test(action.content ?? '')) {
        const [mass, force] = (action.content ?? '').split(',').map(Number);
        if (mass >= 1 && mass <= 20 && force >= 0 && force <= 50) result = { mass, force };
      }
    }
    return result;
  });
  readonly labMass = computed(
    () => (this.followTeacher() ? this.teacherForceLab()?.mass : undefined) ?? this.studentMass(),
  );
  readonly labForce = computed(
    () => (this.followTeacher() ? this.teacherForceLab()?.force : undefined) ?? this.studentForce(),
  );
  readonly acceleration = computed(() => (this.labForce() / this.labMass()).toFixed(2));
  setScienceValue(event: Event, kind: 'mass' | 'force'): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (!Number.isFinite(value)) return;
    this.followTeacher.set(false);
    if (kind === 'mass') this.studentMass.set(Math.max(1, Math.min(20, value)));
    else this.studentForce.set(Math.max(0, Math.min(50, value)));
  }
  readonly dataLabOpen = signal(false);
  readonly dataMode = signal<'array' | 'matrix' | 'stack' | 'queue' | 'trace'>('array');
  readonly arrayValues = [10, 25, 40, 55, 70];
  readonly arrayIndex = signal(0);
  readonly matrixValues = [
    [1, 2, 3],
    [4, 5, 6],
  ];
  readonly matrixRow = signal(0);
  readonly matrixColumn = signal(0);
  readonly stackValues = signal<number[]>([]);
  readonly queueValues = signal<number[]>([]);
  readonly nextValue = signal(10);
  readonly operationMessage = signal('Choose an operation.');
  readonly traceStep = signal(0);
  readonly traceRows = [
    { line: 'int sum = 0;', i: '—', sum: 0 },
    ...this.arrayValues.map((_, i) => ({
      line: 'sum += numbers[i];',
      i: String(i),
      sum: this.arrayValues.slice(0, i + 1).reduce((a, b) => a + b, 0),
    })),
    { line: 'Loop complete', i: '5', sum: 200 },
  ];

  previousTrace(): void {
    this.traceStep.update((n) => Math.max(0, n - 1));
  }
  advanceTrace(): void {
    this.traceStep.update((n) => Math.min(this.traceRows.length - 1, n + 1));
  }

  selectDataMode(mode: 'array' | 'matrix' | 'stack' | 'queue' | 'trace'): void {
    this.dataMode.set(mode);
    this.operationMessage.set('Choose an operation.');
  }

  changeCollection(add: boolean): void {
    const stack = this.dataMode() === 'stack';
    if (!stack && this.dataMode() !== 'queue') return;
    const collection = stack ? this.stackValues : this.queueValues;
    const values = collection();
    if (add) {
      if (values.length >= 6) return;
      const value = this.nextValue();
      collection.set([...values, value]);
      this.nextValue.update((n) => (n === 90 ? 10 : n + 10));
      this.operationMessage.set(`${stack ? 'Pushed' : 'Enqueued'} ${value}.`);
    } else {
      if (!values.length) return;
      const value = stack ? values[values.length - 1] : values[0];
      collection.set(stack ? values.slice(0, -1) : values.slice(1));
      this.operationMessage.set(`${stack ? 'Popped' : 'Dequeued'} ${value}.`);
    }
  }

  resetCollection(): void {
    if (this.dataMode() === 'stack') this.stackValues.set([]);
    else if (this.dataMode() === 'queue') this.queueValues.set([]);
    this.nextValue.set(10);
    this.operationMessage.set('Collection cleared.');
  }

  readonly graphOpen = signal(false);
  readonly slope = signal(1);
  readonly intercept = signal(0);
  readonly graphTicks = Array.from({ length: 11 }, (_, i) => i - 5);
  readonly graphPath = computed(
    () =>
      `M 50 ${150 - (-5 * this.slope() + this.intercept()) * 20} L 250 ${150 - (5 * this.slope() + this.intercept()) * 20}`,
  );

  setGraphValue(event: Event, parameter: 'slope' | 'intercept'): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (!Number.isFinite(value)) return;
    if (parameter === 'slope') this.slope.set(Math.max(-3, Math.min(3, value)));
    else this.intercept.set(Math.max(-5, Math.min(5, value)));
  }

  private static instanceCounter = 0;

  readonly arrowMarkerId = `whiteboard-arrow-${++AiWhiteboard.instanceCounter}`;

  readonly actions = input<WhiteboardAction[]>([]);

  readonly sentenceIndex = input<number>(-1);

  readonly playbackStatus = input<WhiteboardPlaybackStatus>('idle');

  // ==========================================
  // WHITEBOARD TIMELINE
  // ==========================================

  readonly orderedActions = computed(() => {
    return [...this.actions()]

      .filter((action) => Number.isInteger(action.sentenceIndex) && action.sentenceIndex >= 0)

      .sort(
        (a, b) => a.sentenceIndex - b.sentenceIndex || a.actionOrder - b.actionOrder || a.id - b.id,
      );
  });

  readonly totalActions = computed(() => this.orderedActions().length);

  readonly completedActions = computed(() => {
    const index = this.sentenceIndex();

    return this.orderedActions().filter((action) => action.sentenceIndex <= index).length;
  });

  readonly progressPercentage = computed(() => {
    const total = this.totalActions();

    if (!total) {
      return 0;
    }

    return Math.min(100, Math.round((this.completedActions() / total) * 100));
  });

  // ==========================================
  // PROGRESSIVE WHITEBOARD RENDERING
  // ==========================================

  readonly elements = computed<WhiteboardElement[]>(() => {
    const currentIndex = this.sentenceIndex();

    if (currentIndex < 0) {
      return [];
    }

    const board = new Map<string, WhiteboardElement>();

    for (const action of this.orderedActions()) {
      if (action.sentenceIndex > currentIndex) {
        break;
      }

      // Clear the current board.

      if (action.actionType === 'CLEAR') {
        board.clear();

        continue;
      }

      // Remove an existing drawing.

      if (action.actionType === 'REMOVE_ELEMENT') {
        if (action.elementId) {
          board.delete(action.elementId);
        }

        continue;
      }

      if (action.actionType === 'HIGHLIGHT_ELEMENT') {
        const existing = action.elementId ? board.get(action.elementId) : undefined;
        if (existing && action.sentenceIndex === currentIndex) {
          board.set(existing.id, { ...existing, active: true });
        }
        continue;
      }

      const type = action.actionType;

      if (
        type !== 'WRITE_TEXT' &&
        type !== 'WRITE_EQUATION' &&
        type !== 'DRAW_RECTANGLE' &&
        type !== 'DRAW_CIRCLE' &&
        type !== 'DRAW_ARROW' &&
        type !== 'DRAW_LINE'
      ) {
        continue;
      }

      const elementId = action.elementId ?? `action-${action.id}`;

      const content = action.content ?? '';

      board.set(elementId, {
        id: elementId,

        type,

        content,

        lines: this.wrapText(content, type === 'WRITE_EQUATION' ? 42 : 55),

        x: this.safeNumber(action.x, 100, 0, 1000),

        y: this.safeNumber(action.y, 100, 0, 600),

        endX: this.safeNumber(action.endX, 500, 0, 1000),

        endY: this.safeNumber(action.endY, 300, 0, 600),

        width: this.safeNumber(action.width, 180, 1, 1000),

        height: this.safeNumber(action.height, 100, 1, 600),

        color: this.safeColor(action.color),

        sentenceIndex: action.sentenceIndex,

        active: action.sentenceIndex === currentIndex,
      });
    }

    return Array.from(board.values());
  });

  // ==========================================
  // WHITEBOARD DISPLAY STATE
  // ==========================================

  readonly hasContent = computed(() => this.elements().length > 0);

  readonly hasActions = computed(() => this.totalActions() > 0);

  readonly statusLabel = computed(() => {
    switch (this.playbackStatus()) {
      case 'teaching':
        return 'Teaching';

      case 'paused':
        return 'Paused';

      case 'answering':
        return 'Answering question';

      default:
        return this.progressPercentage() === 100 ? 'Demonstration complete' : 'Ready';
    }
  });

  readonly statusIcon = computed(() => {
    switch (this.playbackStatus()) {
      case 'teaching':
        return 'record_voice_over';

      case 'paused':
        return 'pause_circle';

      case 'answering':
        return 'forum';

      default:
        return 'check_circle_outline';
    }
  });

  readonly emptyMessage = computed(() => {
    if (!this.hasActions()) {
      return 'No whiteboard demonstration is available for this step.';
    }

    if (this.sentenceIndex() < 0) {
      return 'Ish will begin drawing when the explanation starts.';
    }

    return 'Waiting for the next whiteboard illustration.';
  });

  // ==========================================
  // TEXT LAYOUT
  // ==========================================

  private wrapText(content: string, maxLength: number): string[] {
    if (!content.trim()) {
      return [];
    }

    const result: string[] = [];

    for (const paragraph of content.split(/\r?\n/)) {
      if (!paragraph.trim()) {
        result.push('');

        continue;
      }

      const words = paragraph.trim().split(/\s+/);

      let currentLine = '';

      for (const word of words) {
        const candidate = currentLine ? `${currentLine} ${word}` : word;

        if (candidate.length > maxLength && currentLine) {
          result.push(currentLine);

          currentLine = word;
        } else {
          currentLine = candidate;
        }
      }

      if (currentLine) {
        result.push(currentLine);
      }
    }

    return result;
  }

  // ==========================================
  // SAFE DRAWING VALUES
  // ==========================================

  private safeNumber(
    value: number | null | undefined,
    fallback: number,
    minimum: number,
    maximum: number,
  ): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return fallback;
    }

    return Math.max(minimum, Math.min(maximum, value));
  }

  private safeColor(value: string | null | undefined): string {
    const color = value ?? '#334155';

    return /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(color) ? color : '#334155';
  }
}
