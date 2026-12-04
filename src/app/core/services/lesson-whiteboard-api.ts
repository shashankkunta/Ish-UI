import { environment } from '../../../environments/environment';
import { Injectable, inject } from '@angular/core';

import { HttpClient } from '@angular/common/http';

import { Observable } from 'rxjs';

// ============================================
// SUPPORTED WHITEBOARD ACTIONS
// ============================================

export type WhiteboardActionType =
  | 'CLEAR'
  | 'WRITE_TEXT'
  | 'WRITE_EQUATION'
  | 'DRAW_RECTANGLE'
  | 'DRAW_CIRCLE'
  | 'DRAW_ARROW'
  | 'REMOVE_ELEMENT'
  | 'HIGHLIGHT_ELEMENT'
  | 'DRAW_LINE'
  | 'SET_FORCE_LAB';

// ============================================
// AI-GENERATED WHITEBOARD ACTION
// ============================================

export interface GeneratedWhiteboardAction {
  sentenceIndex: number;

  actionOrder: number;

  actionType: WhiteboardActionType;

  elementId?: string | null;

  content?: string | null;

  x?: number | null;

  y?: number | null;

  endX?: number | null;

  endY?: number | null;

  width?: number | null;

  height?: number | null;

  color?: string | null;
}

// ============================================
// EXISTING API WHITEBOARD ACTION
// ============================================

export interface WhiteboardAction {
  id: number;

  lessonStepId: number;

  sentenceIndex: number;

  actionOrder: number;

  actionType: WhiteboardActionType;

  elementId: string | null;

  content: string | null;

  x: number | null;

  y: number | null;

  endX: number | null;

  endY: number | null;

  width: number | null;

  height: number | null;

  color: string | null;
}

// ============================================
// WHITEBOARD ACTION VALIDATION
// ============================================

const SUPPORTED_ACTIONS = new Set<WhiteboardActionType>([
  'CLEAR',
  'WRITE_TEXT',
  'WRITE_EQUATION',
  'DRAW_RECTANGLE',
  'DRAW_CIRCLE',
  'DRAW_ARROW',
  'REMOVE_ELEMENT',
  'HIGHLIGHT_ELEMENT',
  'DRAW_LINE',
  'SET_FORCE_LAB',
]);

export function normalizeGeneratedWhiteboardActions(value: unknown): GeneratedWhiteboardAction[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const actions: GeneratedWhiteboardAction[] = [];

  const usedPositions = new Set<string>();

  for (const item of value.slice(0, 100)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      continue;
    }

    const raw = item as Record<string, unknown>;

    const actionType = raw['actionType'] as WhiteboardActionType;

    const sentenceIndex = raw['sentenceIndex'];

    const actionOrder = raw['actionOrder'];

    if (!SUPPORTED_ACTIONS.has(actionType)) {
      continue;
    }

    if (
      typeof sentenceIndex !== 'number' ||
      !Number.isInteger(sentenceIndex) ||
      sentenceIndex < 0 ||
      sentenceIndex > 499
    ) {
      continue;
    }

    if (
      typeof actionOrder !== 'number' ||
      !Number.isInteger(actionOrder) ||
      actionOrder < 0 ||
      actionOrder > 100
    ) {
      continue;
    }

    const position = `${sentenceIndex}:${actionOrder}`;

    if (usedPositions.has(position)) {
      continue;
    }

    const elementId = normalizeText(raw['elementId'], 100);

    const content = normalizeText(raw['content'], 250);

    if (actionType !== 'CLEAR' && !elementId) {
      continue;
    }

    if ((actionType === 'WRITE_TEXT' || actionType === 'WRITE_EQUATION') && !content) {
      continue;
    }

    if (
      actionType === 'SET_FORCE_LAB' &&
      (!/^\d{1,2},\d{1,2}$/.test(content ?? '') ||
        !content ||
        Number(content.split(',')[0]) < 1 ||
        Number(content.split(',')[0]) > 20 ||
        Number(content.split(',')[1]) > 50)
    )
      continue;

    const action: GeneratedWhiteboardAction = {
      sentenceIndex,

      actionOrder,

      actionType,

      elementId,

      content,

      x: normalizeNumber(raw['x'], 0, 1000),

      y: normalizeNumber(raw['y'], 0, 600),

      endX: normalizeNumber(raw['endX'], 0, 1000),

      endY: normalizeNumber(raw['endY'], 0, 600),

      width: normalizeNumber(raw['width'], 1, 1000),

      height: normalizeNumber(raw['height'], 1, 600),

      color: normalizeColor(raw['color']),
    };

    usedPositions.add(position);

    actions.push(action);
  }

  return actions.sort((a, b) => a.sentenceIndex - b.sentenceIndex || a.actionOrder - b.actionOrder);
}

// ============================================
// CONVERT GENERATED ACTIONS FOR THE RENDERER
// ============================================

export function toWhiteboardActions(lessonStepId: number, value: unknown): WhiteboardAction[] {
  const actions = normalizeGeneratedWhiteboardActions(value);

  return actions.map((action, index) => ({
    // Local rendering identifiers.
    // These are not Oracle database IDs.

    id: -(index + 1),

    lessonStepId,

    sentenceIndex: action.sentenceIndex,

    actionOrder: action.actionOrder,

    actionType: action.actionType,

    elementId: action.elementId ?? null,

    content: action.content ?? null,

    x: action.x ?? null,

    y: action.y ?? null,

    endX: action.endX ?? null,

    endY: action.endY ?? null,

    width: action.width ?? null,

    height: action.height ?? null,

    color: action.color ?? null,
  }));
}

// ============================================
// VALIDATION HELPERS
// ============================================

function normalizeText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  const text = value.trim();

  if (!text) {
    return null;
  }

  return text.slice(0, maxLength);
}

function normalizeNumber(value: unknown, minimum: number, maximum: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }

  return Math.max(minimum, Math.min(maximum, value));
}

function normalizeColor(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  return /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(value) ? value : null;
}

// ============================================
// EXISTING WHITEBOARD API
// ============================================

@Injectable({
  providedIn: 'root',
})
export class LessonWhiteboardApiService {
  private readonly http = inject(HttpClient);

  private readonly apiUrl = `${environment.apiUrl}/lessons`;

  getStepWhiteboard(lessonId: number, stepId: number): Observable<WhiteboardAction[]> {
    return this.http.get<WhiteboardAction[]>(
      `${this.apiUrl}/${lessonId}/steps/${stepId}/whiteboard`,
    );
  }
}
