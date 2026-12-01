import {
  Component,
  computed,
  input
} from '@angular/core';

import {
  WhiteboardAction
} from '../../../../core/services/lesson-whiteboard-api';

export type WhiteboardPlaybackStatus =
  | 'idle'
  | 'teaching'
  | 'paused'
  | 'answering';

export interface WhiteboardElement {

  id: string;

  type:
    | 'WRITE_TEXT'
    | 'WRITE_EQUATION'
    | 'DRAW_RECTANGLE'
    | 'DRAW_CIRCLE'
    | 'DRAW_ARROW';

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
  styleUrl: './ai-whiteboard.scss'
})
export class AiWhiteboard {

  private static instanceCounter = 0;

  readonly arrowMarkerId =
    `whiteboard-arrow-${++AiWhiteboard.instanceCounter}`;

  readonly actions =
    input<WhiteboardAction[]>([]);

  readonly sentenceIndex =
    input<number>(-1);

  readonly playbackStatus =
    input<WhiteboardPlaybackStatus>('idle');

  // ==========================================
  // WHITEBOARD TIMELINE
  // ==========================================

  readonly orderedActions = computed(() => {

    return [...this.actions()]

      .filter(action =>
        Number.isInteger(action.sentenceIndex) &&
        action.sentenceIndex >= 0
      )

      .sort((a, b) =>
        a.sentenceIndex - b.sentenceIndex ||
        a.actionOrder - b.actionOrder ||
        a.id - b.id
      );
  });

  readonly totalActions = computed(
    () => this.orderedActions().length
  );

  readonly completedActions = computed(() => {

    const index = this.sentenceIndex();

    return this.orderedActions()
      .filter(action =>
        action.sentenceIndex <= index
      )
      .length;
  });

  readonly progressPercentage = computed(() => {

    const total = this.totalActions();

    if (!total) {
      return 0;
    }

    return Math.min(
      100,
      Math.round(
        this.completedActions() / total * 100
      )
    );
  });

  // ==========================================
  // PROGRESSIVE WHITEBOARD RENDERING
  // ==========================================

  readonly elements =
    computed<WhiteboardElement[]>(() => {

      const currentIndex =
        this.sentenceIndex();

      if (currentIndex < 0) {
        return [];
      }

      const board =
        new Map<string, WhiteboardElement>();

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

        if (
          action.actionType === 'REMOVE_ELEMENT'
        ) {

          if (action.elementId) {
            board.delete(action.elementId);
          }

          continue;
        }

        const type = action.actionType;

        if (
          type !== 'WRITE_TEXT' &&
          type !== 'WRITE_EQUATION' &&
          type !== 'DRAW_RECTANGLE' &&
          type !== 'DRAW_CIRCLE' &&
          type !== 'DRAW_ARROW'
        ) {
          continue;
        }

        const elementId =
          action.elementId ??
          `action-${action.id}`;

        const content =
          action.content ?? '';

        board.set(elementId, {

          id: elementId,

          type,

          content,

          lines: this.wrapText(
            content,
            type === 'WRITE_EQUATION' ? 42 : 55
          ),

          x: this.safeNumber(
            action.x, 100, 0, 1000
          ),

          y: this.safeNumber(
            action.y, 100, 0, 600
          ),

          endX: this.safeNumber(
            action.endX, 500, 0, 1000
          ),

          endY: this.safeNumber(
            action.endY, 300, 0, 600
          ),

          width: this.safeNumber(
            action.width, 180, 1, 1000
          ),

          height: this.safeNumber(
            action.height, 100, 1, 600
          ),

          color: this.safeColor(action.color),

          sentenceIndex: action.sentenceIndex,

          active:
            action.sentenceIndex === currentIndex
        });
      }

      return Array.from(board.values());
    });

  // ==========================================
  // WHITEBOARD DISPLAY STATE
  // ==========================================

  readonly hasContent = computed(
    () => this.elements().length > 0
  );

  readonly hasActions = computed(
    () => this.totalActions() > 0
  );

  readonly statusLabel = computed(() => {

    switch (this.playbackStatus()) {

      case 'teaching':
        return 'Teaching';

      case 'paused':
        return 'Paused';

      case 'answering':
        return 'Answering question';

      default:

        return this.progressPercentage() === 100
          ? 'Demonstration complete'
          : 'Ready';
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

  private wrapText(
    content: string,
    maxLength: number
  ): string[] {

    if (!content.trim()) {
      return [];
    }

    const result: string[] = [];

    for (const paragraph of content.split(/\r?\n/)) {

      if (!paragraph.trim()) {

        result.push('');

        continue;
      }

      const words =
        paragraph.trim().split(/\s+/);

      let currentLine = '';

      for (const word of words) {

        const candidate = currentLine
          ? `${currentLine} ${word}`
          : word;

        if (
          candidate.length > maxLength &&
          currentLine
        ) {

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
    maximum: number
  ): number {

    if (
      typeof value !== 'number' ||
      !Number.isFinite(value)
    ) {
      return fallback;
    }

    return Math.max(
      minimum,
      Math.min(maximum, value)
    );
  }

  private safeColor(
    value: string | null | undefined
  ): string {

    const color = value ?? '#334155';

    return /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/
      .test(color)
      ? color
      : '#334155';
  }
}