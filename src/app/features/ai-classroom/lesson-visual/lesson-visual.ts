import {
  Component,
  ElementRef,
  computed,
  effect,
  input,
  viewChild
} from '@angular/core';
import type {
  GeneratedWhiteboardAction
} from '../../../core/services/lesson-whiteboard-api'
import { NgTemplateOutlet } from '@angular/common';
import {
  VisualAction
} from '../../../core/models/teaching-event';

// ============================================
// VISUAL MODELS
// ============================================

export interface DiagramAction {
  sentenceIndex: number;
  visualAction: VisualAction;
  value?: number | null;
}

export type LessonVisualType =
  | 'none'
  | 'flowchart'
  | 'diagram'
  | 'graph'
  | 'equation'
  | 'code'
  | 'image'
  | 'table'
  | 'chart'
  | 'timeline'
  | 'whiteboard';

export interface LessonVisualNode {
  id: string;
  label: string;
  type?: string;
  description?: string;

  // Optional explicit layout.
  x?: number;
  y?: number;
}

export interface LessonVisualEdge {
  from: string;
  to: string;
  label?: string;
}

export interface VisualTeachingEvent {
  sentenceIndex: number;
  narration: string;

  startLine?: number | null;
  endLine?: number | null;

  highlightNodeIds?: string[];

  highlightEdges?: Array<{
    from: string;
    to: string;
  }>;

  equationStepIndex?: number;
  tableRowIndex?: number;
  chartPointIndex?: number;
  graphPointIndex?: number;
  timelineIndex?: number;

  expectedOutput?: string;

  variables?: Array<{
    name: string;
    value: string | number | boolean | null;
  }>;
}

export interface VisualGraphPoint {
  x: number;
  y: number;
  label?: string;
}

export interface VisualEquationStep {
  expression: string;
  explanation?: string;
}

export interface VisualChartItem {
  label: string;
  value: number;
}

export interface VisualTimelineItem {
  title: string;
  date?: string;
  description?: string;
}

export interface LessonVisualSpec {

  type: LessonVisualType;

  title?: string;

  description?: string;

  nodes?: LessonVisualNode[];

  edges?: LessonVisualEdge[];

  layout?:
    | 'vertical'
    | 'horizontal'
    | 'tree';

  highlightSequence?: string[];


  expression?: string;

  equationSteps?: VisualEquationStep[];


  points?: VisualGraphPoint[];

  xLabel?: string;

  yLabel?: string;

  code?: string;

  language?: string;

  fileName?: string;

  expectedOutput?: string;


  imageUrl?: string;

  columns?: string[];

  rows?: Array<
    Array<string | number | null>
  >;


  chartType?: 'bar' | 'line';

  chartData?: VisualChartItem[];

  timeline?: VisualTimelineItem[];


  actions?: GeneratedWhiteboardAction[];


  teachingEvents?: VisualTeachingEvent[];
}


interface PositionedNode extends LessonVisualNode {
  x: number;
  y: number;
  lines: string[];
  shape: 'decision' | 'terminal' | 'process';
}

interface PositionedEdge extends LessonVisualEdge {
  path: string;
  labelX: number;
  labelY: number;
}

interface PlottedPoint extends VisualGraphPoint {
  screenX: number;
  screenY: number;
}

interface GraphTick {
  value: number;
  position: number;
}

interface CodeToken {
  text: string;
  kind:
    | 'plain'
    | 'keyword'
    | 'string'
    | 'number'
    | 'comment';
}


// ============================================
// COMPONENT
// ============================================

@Component({
  selector: 'app-lesson-visual',
  standalone: true,
  imports: [NgTemplateOutlet],
  templateUrl: './lesson-visual.html',
  styleUrl: './lesson-visual.scss'
})
export class LessonVisual {

  // ==========================================
  // EXISTING INPUTS
  // ==========================================

  readonly subject = input.required<string>();

  readonly stepTitle = input.required<string>();

  readonly teachingCue = input<number>(-1);

  readonly diagramActions =
    input<DiagramAction[]>([]);

  readonly visualAction =
    input<VisualAction>('reset-visual');

  readonly visualValue = input<number>(0);

  readonly visualSpec =
    input<LessonVisualSpec | null>(null);


  // ==========================================
  // GENERAL VISUAL STATE
  // ==========================================

  readonly visualType = computed<LessonVisualType>(
    () => this.visualSpec()?.type ?? 'none'
  );

  readonly hasVisual = computed(
    () => this.visualType() !== 'none'
  );

  readonly visualTitle = computed(
    () =>
      this.visualSpec()?.title?.trim()
      || this.stepTitle()
  );

  readonly visualDescription = computed(
    () =>
      this.visualSpec()?.description?.trim()
      || ''
  );

  readonly visualLabel = computed(() => {

    const labels: Record<LessonVisualType, string> = {
      none: '',
      diagram: 'Diagram',
      flowchart: 'Flowchart',
      graph: 'Interactive graph',
      equation: 'Mathematical solution',
      code: 'Code Studio',
      image: 'Illustration',
      table: 'Data table',
      chart: 'Data chart',
      timeline: 'Timeline',
      whiteboard: 'whiteboard'
    };

    return labels[this.visualType()];
  });


  // ==========================================
  // TEACHING SYNCHRONIZATION
  // ==========================================

  readonly activeTeachingEvent =
    computed<VisualTeachingEvent | null>(() => {

      const cue = this.teachingCue();

      if (cue < 0) {
        return null;
      }

      const events =
        this.visualSpec()?.teachingEvents ?? [];

      return [...events]
        .filter(event =>
          event.sentenceIndex <= cue
        )
        .sort((a, b) =>
          b.sentenceIndex - a.sentenceIndex
        )[0] ?? null;
    });


  // ==========================================
  // DIAGRAM DATA
  // ==========================================

  readonly nodes = computed(
    () => this.visualSpec()?.nodes ?? []
  );

  readonly edges = computed(
    () => this.visualSpec()?.edges ?? []
  );

  readonly activeNodeIds = computed<string[]>(() => {

    const event = this.activeTeachingEvent();

    if (event?.highlightNodeIds !== undefined) {
      return event.highlightNodeIds;
    }

    const sequence =
      this.visualSpec()?.highlightSequence;

    const cue = this.teachingCue();

    if (!sequence || cue < 0) {
      return [];
    }

    const nodeId = sequence[cue];

    return nodeId ? [nodeId] : [];
  });

  readonly activeHighlight = computed<string | null>(
    () => this.activeNodeIds()[0] ?? null
  );

  isNodeActive(nodeId: string): boolean {
    return this.activeNodeIds().includes(nodeId);
  }

  isEdgeActive(edge: LessonVisualEdge): boolean {

    const activeEdges =
      this.activeTeachingEvent()?.highlightEdges;

    if (activeEdges !== undefined) {

      return activeEdges.some(item =>
        item.from === edge.from &&
        item.to === edge.to
      );
    }

    const active = this.activeNodeIds();

    return (
      active.includes(edge.from) &&
      active.includes(edge.to)
    );
  }


  // ==========================================
  // DIAGRAM LAYOUT
  // ==========================================

  readonly positionedNodes =
    computed<PositionedNode[]>(() => {

      const nodes = this.nodes().slice(0, 30);

      const layout =
        this.visualSpec()?.layout ?? 'vertical';

      if (layout === 'tree') {
        return this.buildTreeLayout(nodes);
      }

      return nodes.map((node, index) => {

        let x = 300;
        let y = 75 + index * 140;

        if (layout === 'horizontal') {
          x = 150 + index * 280;
          y = 110;
        }

        if (
          Number.isFinite(node.x) &&
          Number.isFinite(node.y)
        ) {
          x = Math.max(
            120,
            Math.min(10000, node.x!)
          );

          y = Math.max(
            65,
            Math.min(10000, node.y!)
          );
        }

        return {
          ...node,
          x,
          y,
          lines: this.wrapLabel(node.label, 24),
          shape: this.nodeShape(node)
        };
      });
    });


  private buildTreeLayout(
    nodes: LessonVisualNode[]
  ): PositionedNode[] {

    const ids = new Set(
      nodes.map(node => node.id)
    );

    const edges = this.edges().filter(edge =>
      ids.has(edge.from) &&
      ids.has(edge.to) &&
      edge.from !== edge.to
    );

    const incoming = new Map<string, number>();

    const levels = new Map<string, number>();

    for (const node of nodes) {
      incoming.set(node.id, 0);
      levels.set(node.id, 0);
    }

    for (const edge of edges) {
      incoming.set(
        edge.to,
        (incoming.get(edge.to) ?? 0) + 1
      );
    }

    const queue = nodes
      .filter(node =>
        incoming.get(node.id) === 0
      )
      .map(node => node.id);

    const processed = new Set<string>();

    while (queue.length > 0) {

      const id = queue.shift()!;

      processed.add(id);

      for (const edge of edges.filter(
        item => item.from === id
      )) {

        levels.set(
          edge.to,
          Math.max(
            levels.get(edge.to) ?? 0,
            (levels.get(id) ?? 0) + 1
          )
        );

        const count =
          (incoming.get(edge.to) ?? 1) - 1;

        incoming.set(edge.to, count);

        if (count === 0) {
          queue.push(edge.to);
        }
      }
    }

    // Cyclic diagrams use the existing
    // vertical layout as a safe fallback.

    if (processed.size !== nodes.length) {

      return nodes.map((node, index) => ({
        ...node,
        x: 300,
        y: 75 + index * 140,
        lines: this.wrapLabel(node.label, 24),
        shape: this.nodeShape(node)
      }));
    }

    const groups =
      new Map<number, LessonVisualNode[]>();

    for (const node of nodes) {

      const level = levels.get(node.id) ?? 0;

      const group = groups.get(level) ?? [];

      group.push(node);

      groups.set(level, group);
    }

    const largestGroup = Math.max(
      1,
      ...Array.from(groups.values())
        .map(group => group.length)
    );

    const width = Math.max(
      600,
      largestGroup * 280 + 40
    );

    const result: PositionedNode[] = [];

    for (const [level, group] of groups) {

      const startX =
        (width - (group.length - 1) * 280) / 2;

      group.forEach((node, index) => {

        result.push({
          ...node,
          x: startX + index * 280,
          y: 75 + level * 160,
          lines: this.wrapLabel(node.label, 24),
          shape: this.nodeShape(node)
        });
      });
    }

    return result;
  }


  readonly positionedEdges =
    computed<PositionedEdge[]>(() => {

      const nodes = new Map(
        this.positionedNodes().map(
          node => [node.id, node]
        )
      );

      return this.edges().flatMap(edge => {

        const from = nodes.get(edge.from);
        const to = nodes.get(edge.to);

        if (!from || !to || from.id === to.id) {
          return [];
        }

        const dx = to.x - from.x;
        const dy = to.y - from.y;

        const fromHalfWidth =
          from.shape === 'decision' ? 115 : 110;

        const toHalfWidth =
          to.shape === 'decision' ? 115 : 110;

        const fromHalfHeight =
          from.shape === 'decision' ? 52 : 43;

        const toHalfHeight =
          to.shape === 'decision' ? 52 : 43;

        // Horizontal connections.

        if (
          Math.abs(dx) > Math.abs(dy) &&
          Math.abs(dx) > 240
        ) {

          const direction = dx > 0 ? 1 : -1;

          const startX =
            from.x + direction * fromHalfWidth;

          const endX =
            to.x - direction * (toHalfWidth + 6);

          const middleX = (startX + endX) / 2;

          return [{
            ...edge,
            path:
              `M ${startX} ${from.y}
               C ${middleX} ${from.y},
                 ${middleX} ${to.y},
                 ${endX} ${to.y}`,
            labelX: middleX,
            labelY: (from.y + to.y) / 2 - 12
          }];
        }

        // Forward vertical connections.

        if (dy > 100) {

          const startY = from.y + fromHalfHeight;

          const endY =
            to.y - toHalfHeight - 6;

          const middleY = (startY + endY) / 2;

          return [{
            ...edge,
            path:
              `M ${from.x} ${startY}
               C ${from.x} ${middleY},
                 ${to.x} ${middleY},
                 ${to.x} ${endY}`,
            labelX: (from.x + to.x) / 2 + 20,
            labelY: middleY - 8
          }];
        }

        // Backward connections and loops.

        const sideX =
          Math.max(from.x, to.x) + 175;

        return [{
          ...edge,
          path:
            `M ${from.x + fromHalfWidth} ${from.y}
             C ${sideX} ${from.y},
               ${sideX} ${to.y},
               ${to.x + toHalfWidth + 6} ${to.y}`,
          labelX: sideX,
          labelY: (from.y + to.y) / 2 - 10
        }];
      });
    });


  readonly diagramWidth = computed(
    () => Math.max(
      600,
      ...this.positionedNodes()
        .map(node => node.x + 210)
    )
  );

  readonly diagramHeight = computed(
    () => Math.max(
      180,
      ...this.positionedNodes()
        .map(node => node.y + 85)
    )
  );

  readonly diagramViewBox = computed(
    () =>
      `0 0 ${this.diagramWidth()} ${this.diagramHeight()}`
  );


  private nodeShape(
    node: LessonVisualNode
  ): PositionedNode['shape'] {

    const type = node.type?.toLowerCase() ?? '';

    if (
      type === 'decision' ||
      type === 'condition' ||
      type === 'diamond'
    ) {
      return 'decision';
    }

    if (
      type === 'start' ||
      type === 'end' ||
      type === 'terminal'
    ) {
      return 'terminal';
    }

    return 'process';
  }


  private wrapLabel(
    label: string,
    maxCharacters: number
  ): string[] {

    const words = label.trim().split(/\s+/);

    const lines: string[] = [];

    let current = '';

    for (const word of words) {

      const candidate = current
        ? `${current} ${word}`
        : word;

      if (
        candidate.length > maxCharacters &&
        current
      ) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }

    if (current) {
      lines.push(current);
    }

    const visible = lines.slice(0, 3);

    return visible.map((line, index) => {

      const truncated =
        line.length > maxCharacters + 6 ||
        (
          index === visible.length - 1 &&
          lines.length > visible.length
        );

      return truncated
        ? `${line.slice(0, maxCharacters + 3)}…`
        : line;
    });
  }


  // ==========================================
  // CODE STUDIO
  // ==========================================

  readonly code = computed(
    () => this.visualSpec()?.code ?? ''
  );

  readonly language = computed(
    () => this.visualSpec()?.language ?? 'text'
  );

  readonly fileName = computed(() => {

    const supplied =
      this.visualSpec()?.fileName?.trim();

    if (supplied) {
      return supplied;
    }

    const extensions: Record<string, string> = {
      java: 'java',
      python: 'py',
      javascript: 'js',
      typescript: 'ts',
      html: 'html',
      css: 'css',
      scss: 'scss',
      sql: 'sql',
      json: 'json',
      bash: 'sh',
      shell: 'sh',
      cpp: 'cpp',
      c: 'c',
      csharp: 'cs',
      kotlin: 'kt'
    };

    const extension =
      extensions[this.language().toLowerCase()]
      ?? 'txt';

    return `example.${extension}`;
  });

  readonly codeLines = computed(
    () => this.code().split(/\r\n|\r|\n/)
  );

  readonly highlightedCodeRange = computed(() => {

    const event = this.activeTeachingEvent();

    const start = event?.startLine;
    const end = event?.endLine ?? start;

    if (
      start == null ||
      end == null ||
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 1 ||
      end < start ||
      end > this.codeLines().length
    ) {
      return null;
    }

    return { start, end };
  });

  readonly activeCodeLine = computed<number | null>(
    () => this.highlightedCodeRange()?.start ?? null
  );

  isCodeLineActive(line: number): boolean {

    const range = this.highlightedCodeRange();

    return range !== null &&
      line >= range.start &&
      line <= range.end;
  }

  readonly expectedOutput = computed(
    () =>
      this.activeTeachingEvent()?.expectedOutput
      ?? this.visualSpec()?.expectedOutput
      ?? ''
  );

  readonly variables = computed(
    () => this.activeTeachingEvent()?.variables ?? []
  );


  // Lightweight display-only syntax coloring.
  // No generated code is executed.

  readonly tokenizedCode = computed(() =>
    this.codeLines().map(line =>
      this.tokenizeLine(line)
    )
  );

  private tokenizeLine(
    line: string
  ): CodeToken[] {

    const keywords = new Set([
      'public', 'private', 'protected',
      'class', 'interface', 'static',
      'final', 'void', 'int', 'double',
      'float', 'boolean', 'char', 'long',
      'short', 'byte', 'new', 'return',
      'if', 'else', 'for', 'while',
      'do', 'switch', 'case', 'break',
      'continue', 'import', 'package',
      'extends', 'implements', 'try',
      'catch', 'throw', 'throws',
      'finally', 'null', 'true', 'false',
      'const', 'let', 'var', 'function',
      'async', 'await', 'export',
      'default', 'this', 'super',
      'def', 'print', 'in', 'from',
      'as', 'pass', 'lambda', 'None',
      'True', 'False', 'and', 'or',
      'not', 'SELECT', 'FROM', 'WHERE',
      'JOIN', 'ON', 'GROUP', 'BY',
      'ORDER', 'INSERT', 'INTO',
      'UPDATE', 'DELETE', 'CREATE',
      'TABLE', 'VALUES', 'AS',
      'AND', 'OR', 'NULL', 'DISTINCT'
    ]);

    const language =
      this.language().toLowerCase();

    const pattern =
      language === 'python' ||
      language === 'bash' ||
      language === 'shell'
        ? /(#.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_]\w*\b)/g
        : language === 'sql'
          ? /(--.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_]\w*\b)/g
          : /(\/\/.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_]\w*\b)/g;

    const tokens: CodeToken[] = [];

    let lastIndex = 0;

    for (const match of line.matchAll(pattern)) {

      const index = match.index ?? 0;

      if (index > lastIndex) {

        tokens.push({
          text: line.slice(lastIndex, index),
          kind: 'plain'
        });
      }

      const text = match[0];

      let kind: CodeToken['kind'] = 'plain';

      if (match[1]) {
        kind = 'comment';
      } else if (match[2]) {
        kind = 'string';
      } else if (match[3]) {
        kind = 'number';
      } else if (
        keywords.has(text) ||
        (
          language === 'sql' &&
          keywords.has(text.toUpperCase())
        )
      ) {
        kind = 'keyword';
      }

      tokens.push({ text, kind });

      lastIndex = index + text.length;
    }

    if (lastIndex < line.length) {

      tokens.push({
        text: line.slice(lastIndex),
        kind: 'plain'
      });
    }

    return tokens;
  }


  // ==========================================
  // PROGRESSIVE EQUATIONS
  // ==========================================

  readonly expression = computed(
    () => this.visualSpec()?.expression ?? ''
  );

  readonly equationSteps = computed(() => {

    const steps =
      this.visualSpec()?.equationSteps ?? [];

    if (steps.length > 0) {
      return steps.slice(0, 50);
    }

    return this.expression()
      ? [{ expression: this.expression() }]
      : [];
  });

  readonly activeEquationIndex = computed(() => {

    const index =
      this.activeTeachingEvent()?.equationStepIndex;

    if (index !== undefined) {

      return Math.max(
        0,
        Math.min(
          this.equationSteps().length - 1,
          index
        )
      );
    }

    if (this.visualAction() === 'highlight-equation') {

      return Math.max(
        0,
        Math.min(
          this.equationSteps().length - 1,
          Math.trunc(this.visualValue())
        )
      );
    }

    return this.teachingCue() < 0
      ? this.equationSteps().length - 1
      : Math.min(
          this.teachingCue(),
          this.equationSteps().length - 1
        );
  });

  readonly visibleEquationSteps = computed(
    () => this.equationSteps().slice(
      0,
      this.activeEquationIndex() + 1
    )
  );


  // ==========================================
  // GRAPH PLOTTING
  // ==========================================

  readonly graphPoints = computed(() =>
    (this.visualSpec()?.points ?? [])
      .filter(point =>
        Number.isFinite(point.x) &&
        Number.isFinite(point.y) &&
        Math.abs(point.x) <= 1e12 &&
        Math.abs(point.y) <= 1e12
      )
      .slice(0, 1000)
      .sort((a, b) => a.x - b.x)
  );

  readonly graphBounds = computed(() => {

    const points = this.graphPoints();

    const xs = points.map(point => point.x);
    const ys = points.map(point => point.y);

    let minX = Math.min(0, ...xs);
    let maxX = Math.max(0, ...xs);

    let minY = Math.min(0, ...ys);
    let maxY = Math.max(0, ...ys);

    if (minX === maxX) {
      minX -= 1;
      maxX += 1;
    }

    if (minY === maxY) {
      minY -= 1;
      maxY += 1;
    }

    const paddingX = (maxX - minX) * 0.08;
    const paddingY = (maxY - minY) * 0.08;

    return {
      minX: minX - paddingX,
      maxX: maxX + paddingX,
      minY: minY - paddingY,
      maxY: maxY + paddingY
    };
  });

  private graphX(value: number): number {

    const bounds = this.graphBounds();

    return 65 +
      (
        (value - bounds.minX) /
        (bounds.maxX - bounds.minX)
      ) * 570;
  }

  private graphY(value: number): number {

    const bounds = this.graphBounds();

    return 320 -
      (
        (value - bounds.minY) /
        (bounds.maxY - bounds.minY)
      ) * 280;
  }

  readonly plottedPoints = computed<PlottedPoint[]>(
    () => this.graphPoints().map(point => ({
      ...point,
      screenX: this.graphX(point.x),
      screenY: this.graphY(point.y)
    }))
  );

  readonly graphPath = computed(
    () => this.plottedPoints()
      .map((point, index) =>
        `${index === 0 ? 'M' : 'L'} ` +
        `${point.screenX} ${point.screenY}`
      )
      .join(' ')
  );

  readonly graphXAxis = computed(
    () => this.graphY(0)
  );

  readonly graphYAxis = computed(
    () => this.graphX(0)
  );

  readonly graphXTicks = computed<GraphTick[]>(() => {

    const bounds = this.graphBounds();

    return Array.from({ length: 6 }, (_, index) => {

      const value =
        bounds.minX +
        (bounds.maxX - bounds.minX) * index / 5;

      return {
        value,
        position: this.graphX(value)
      };
    });
  });

  readonly graphYTicks = computed<GraphTick[]>(() => {

    const bounds = this.graphBounds();

    return Array.from({ length: 6 }, (_, index) => {

      const value =
        bounds.minY +
        (bounds.maxY - bounds.minY) * index / 5;

      return {
        value,
        position: this.graphY(value)
      };
    });
  });

  readonly activeGraphPoint = computed(() => {

    const points = this.plottedPoints();

    const index =
      this.activeTeachingEvent()?.graphPointIndex;

    if (index !== undefined) {
      return points[index] ?? null;
    }

    if (
      this.visualAction() === 'set-graph-x' &&
      points.length > 0
    ) {

      const x = this.visualValue();

      return points.reduce((closest, point) =>
        Math.abs(point.x - x) <
        Math.abs(closest.x - x)
          ? point
          : closest
      );
    }

    return null;
  });

  formatNumber(value: number): string {

    if (!Number.isFinite(value)) {
      return '—';
    }

    if (
      Math.abs(value) >= 1000000 ||
      (
        value !== 0 &&
        Math.abs(value) < 0.001
      )
    ) {
      return value.toExponential(2);
    }

    return Number(value.toFixed(2)).toString();
  }


  // ==========================================
  // DATA TABLES
  // ==========================================

  readonly columns = computed(
    () => (this.visualSpec()?.columns ?? [])
      .slice(0, 15)
  );

  readonly rows = computed(
    () => (this.visualSpec()?.rows ?? [])
      .slice(0, 100)
      .map(row =>
        this.columns().map(
          (_, index) => row[index] ?? null
        )
      )
  );

  readonly activeTableRow = computed(
    () =>
      this.activeTeachingEvent()?.tableRowIndex
      ?? -1
  );


  // ==========================================
  // DATA CHARTS
  // ==========================================

  readonly chartData = computed(
    () => (this.visualSpec()?.chartData ?? [])
      .filter(item =>
        Number.isFinite(item.value) &&
        Math.abs(item.value) <= 1e12
      )
      .slice(0, 30)
  );

  readonly chartType = computed(
    () => this.visualSpec()?.chartType ?? 'bar'
  );

  readonly chartBounds = computed(() => {

    const values = this.chartData()
      .map(item => item.value);

    const min = Math.min(0, ...values);

    let max = Math.max(0, ...values);

    if (max === min) {
      max = min + 1;
    }

    return { min, max };
  });

  private chartY(value: number): number {

    const { min, max } = this.chartBounds();

    return 270 -
      ((value - min) / (max - min)) * 225;
  }

  readonly chartBaseline = computed(
    () => this.chartY(0)
  );

  readonly chartBars = computed(() => {

    const data = this.chartData();

    const spacing =
      560 / Math.max(1, data.length);

    const width = Math.min(55, spacing * 0.65);

    return data.map((item, index) => {

      const centerX =
        70 + spacing * index + spacing / 2;

      const valueY = this.chartY(item.value);

      const baseline = this.chartBaseline();

      return {
        ...item,
        centerX,
        valueY,
        x: centerX - width / 2,
        y: Math.min(valueY, baseline),
        width,
        height: Math.abs(baseline - valueY)
      };
    });
  });

  readonly chartLinePath = computed(
    () => this.chartBars()
      .map((item, index) =>
        `${index === 0 ? 'M' : 'L'} ` +
        `${item.centerX} ${item.valueY}`
      )
      .join(' ')
  );

  readonly chartTicks = computed(() => {

    const { min, max } = this.chartBounds();

    return Array.from({ length: 6 }, (_, index) => {

      const value =
        min + (max - min) * index / 5;

      return {
        value,
        position: this.chartY(value)
      };
    });
  });

  readonly activeChartIndex = computed(
    () =>
      this.activeTeachingEvent()?.chartPointIndex
      ?? -1
  );


  // ==========================================
  // TIMELINE
  // ==========================================

  readonly timeline = computed(
    () => (this.visualSpec()?.timeline ?? [])
      .slice(0, 50)
  );

  readonly activeTimelineIndex = computed(
    () =>
      this.activeTeachingEvent()?.timelineIndex
      ?? -1
  );


  // ==========================================
  // IMAGE
  // ==========================================

  readonly imageUrl = computed(
    () => this.visualSpec()?.imageUrl ?? ''
  );


  // ==========================================
  // AUTOMATIC SCROLLING
  // ==========================================

  private readonly codeViewport =
    viewChild<ElementRef<HTMLElement>>(
      'codeViewport'
    );

  private readonly diagramViewport =
    viewChild<ElementRef<HTMLElement>>(
      'diagramViewport'
    );

  constructor() {

    effect(onCleanup => {

      const type = this.visualType();

      const line = this.activeCodeLine();

      const nodeId = this.activeHighlight();

      const codeViewport =
        this.codeViewport()?.nativeElement;

      const diagramViewport =
        this.diagramViewport()?.nativeElement;

      if (
        typeof requestAnimationFrame !== 'function'
      ) {
        return;
      }

      const frame = requestAnimationFrame(() => {

        if (
          type === 'code' &&
          line !== null &&
          codeViewport
        ) {

          const target = Array.from(
            codeViewport.querySelectorAll<HTMLElement>(
              '.code-line'
            )
          )[line - 1];

          if (target) {
            this.scrollToElement(
              codeViewport,
              target
            );
          }
        }

        if (
          (
            type === 'diagram' ||
            type === 'flowchart'
          ) &&
          nodeId &&
          diagramViewport
        ) {

          const target = Array.from(
            diagramViewport.querySelectorAll<SVGGElement>(
              '.diagram-node'
            )
          ).find(node =>
            node.getAttribute('data-node-id')
              === nodeId
          );

          if (target) {
            this.scrollToElement(
              diagramViewport,
              target
            );
          }
        }
      });

      onCleanup(() =>
        cancelAnimationFrame(frame)
      );
    });
  }


  private scrollToElement(
    viewport: HTMLElement,
    target: Element
  ): void {

    const container =
      viewport.getBoundingClientRect();

    const element =
      target.getBoundingClientRect();

    if (
      container.height <= 0 ||
      element.height <= 0
    ) {
      return;
    }

    const top = Math.max(
      0,
      Math.min(
        viewport.scrollHeight -
          viewport.clientHeight,

        viewport.scrollTop +
          element.top +
          element.height / 2 -
          container.top -
          container.height / 2
      )
    );

    const left = Math.max(
      0,
      Math.min(
        viewport.scrollWidth -
          viewport.clientWidth,

        viewport.scrollLeft +
          element.left +
          element.width / 2 -
          container.left -
          container.width / 2
      )
    );

    if (
      Math.abs(top - viewport.scrollTop) < 4 &&
      Math.abs(left - viewport.scrollLeft) < 4
    ) {
      return;
    }

    viewport.scrollTo({
      top,
      left,
      behavior: 'smooth'
    });
  }
}