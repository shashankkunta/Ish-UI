
import { TeachingScript } from '../models/teaching-event';

export const TEACHING_SCRIPTS: TeachingScript[] = [
  {
    lessonId: 2001,
    stepIndex: 1,
    events: [
      {
        id: 'force-intro',
        sentence: 'Newton’s second law explains how force affects acceleration.',
        visualAction: 'reset-visual'
      },
      {
        id: 'force-apply',
        sentence: 'Imagine applying a force of ten newtons to a two kilogram block.',
        visualAction: 'set-force',
        value: 10
      },
      {
        id: 'force-result',
        sentence: 'Using force equals mass times acceleration, the acceleration is five meters per second squared.',
        visualAction: 'highlight-equation'
      }
    ]
  },
  {
    lessonId: 1001,
    stepIndex: 1,
    events: [
      {
        id: 'limit-intro',
        sentence: 'A limit describes the value a function approaches.',
        visualAction: 'reset-visual'
      },
      {
        id: 'limit-move',
        sentence: 'Move the point along the graph and watch the output change.',
        visualAction: 'set-graph-x',
        value: 5
      }
    ]
  },
  {
    lessonId: 3001,
    stepIndex: 1,
    events: [
      {
        id: 'bond-intro',
        sentence: 'In ionic bonding, one atom transfers an electron to another.',
        visualAction: 'reset-visual'
      },
      {
        id: 'bond-form',
        sentence: 'After electron transfer, the resulting positive and negative ions attract each other.',
        visualAction: 'show-bond'
      }
    ]
  }
];
