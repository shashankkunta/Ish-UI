
import { Injectable } from '@angular/core';
import { TEACHING_SCRIPTS } from '../data/teaching-scripts';
import { TeachingScript } from '../models/teaching-event';

@Injectable({
  providedIn: 'root'
})
export class TeachingScriptService {
  getScript(
    lessonId: number,
    stepIndex: number
  ): TeachingScript | null {
    return TEACHING_SCRIPTS.find(
      script =>
        script.lessonId === lessonId &&
        script.stepIndex === stepIndex
    ) ?? null;
  }
}
