import {
  Injectable,
  inject,
  signal
} from '@angular/core';

import {
  CourseLevel
} from '../models/custom-learning-path';

import { Auth } from './auth';

export interface IshLearningPlanIntent {

  goal: string;

  topic: string;

  level?: CourseLevel | null;

  durationWeeks?: number | null;

  hoursPerDay?: number | null;

  learningObjective?: string | null;

  existingKnowledge?: string[];

  preferredTopics?: string[];

  excludedTopics?: string[];

  preferences?: Record<string, string>;

  // Compatibility with the existing career planner.

  careerGoal?: string | null;

  frontend?: string[];

  backend?: string[];

  databases?: string[];

  existingSkills?: string[];

}

interface PendingLearningPlan {

  plan: IshLearningPlanIntent;

  userId: string;

  sessionGeneration: number;

}

@Injectable({
  providedIn: 'root'
})
export class IshLearningPlanHandoffService {

  private readonly auth = inject(Auth);

  private readonly pendingPlan =
    signal<PendingLearningPlan | null>(null);


  // ==========================================
  // STORE LEARNING PLAN
  // ==========================================

  setPlan(plan: IshLearningPlanIntent): void {

    const user = this.auth.currentUser();

    if (
      !user ||
      !this.auth.isLoggedIn() ||
      this.auth.isLoggingOut() ||
      this.auth.isLoggingIn()
    ) {

      this.clear();

      return;

    }

    this.pendingPlan.set({

      userId: String(user.id),

      sessionGeneration:
        this.auth.getSessionGeneration(),

      plan: {

        ...plan,

        existingKnowledge: [
          ...(plan.existingKnowledge ?? [])
        ],

        preferredTopics: [
          ...(plan.preferredTopics ?? [])
        ],

        excludedTopics: [
          ...(plan.excludedTopics ?? [])
        ],

        preferences: {
          ...(plan.preferences ?? {})
        },

        frontend: [
          ...(plan.frontend ?? [])
        ],

        backend: [
          ...(plan.backend ?? [])
        ],

        databases: [
          ...(plan.databases ?? [])
        ],

        existingSkills: [
          ...(plan.existingSkills ?? [])
        ]

      }

    });

  }


  // ==========================================
  // CONSUME LEARNING PLAN
  // ==========================================

  consumePlan(): IshLearningPlanIntent | null {

    const pending = this.pendingPlan();

    this.pendingPlan.set(null);

    if (!pending) {
      return null;
    }

    const user = this.auth.currentUser();

    if (
      !user ||
      !this.auth.isLoggedIn() ||
      this.auth.isLoggingOut() ||
      this.auth.isLoggingIn() ||
      String(user.id) !== pending.userId ||
      !this.auth.isCurrentSession(
        pending.sessionGeneration
      )
    ) {

      return null;

    }

    return pending.plan;

  }


  // ==========================================
  // CLEAR PENDING PLAN
  // ==========================================

  clear(): void {

    this.pendingPlan.set(null);

  }

}