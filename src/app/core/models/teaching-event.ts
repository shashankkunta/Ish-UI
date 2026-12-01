export type TeachingWorkspace =
  | 'whiteboard'
  | 'code'
  | 'visual'
  | 'data'
  | 'practice';


// ============================================
// EXISTING VISUAL ACTIONS
// ============================================

export type VisualAction =
  | 'set-graph-x'
  | 'set-force'
  | 'show-bond'
  | 'reset-visual'
  | 'highlight-equation';


// ============================================
// WORKSPACE ACTIONS
// ============================================

export type TeachingWorkspaceAction =
  | {
      type: 'switch-workspace';
      workspace: TeachingWorkspace;
    }
  | {
      type: 'highlight-nodes';
      nodeIds: string[];
    }
  | {
      type: 'highlight-edges';
      edges: Array<{
        from: string;
        to: string;
      }>;
    }
  | {
      type: 'highlight-code';
      startLine: number;
      endLine: number;
    }
  | {
      type: 'highlight-equation-step';
      stepIndex: number;
    }
  | {
      type: 'highlight-table-row';
      rowIndex: number;
    }
  | {
      type: 'highlight-chart-point';
      pointIndex: number;
      seriesId?: string;
    }
  | {
      type: 'highlight-whiteboard-element';
      elementIds: string[];
    }
  | {
      type: 'clear-highlight';
    };


// ============================================
// TEACHING EVENT
// ============================================

export interface TeachingEvent {

  id: string;

  sentence: string;

  // Existing properties.
  // Preserved for backward compatibility.

  visualAction: VisualAction;

  value?: number;


  // Optional workspace synchronization.

  sentenceIndex?: number;

  workspace?: TeachingWorkspace;

  actions?: TeachingWorkspaceAction[];
}


// ============================================
// TEACHING SCRIPT
// ============================================

export interface TeachingScript {

  lessonId: number;

  stepIndex: number;

  events: TeachingEvent[];
}