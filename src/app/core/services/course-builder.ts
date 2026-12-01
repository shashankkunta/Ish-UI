
import { Injectable } from '@angular/core';

import {
  CourseDraft,
  CourseLevel,
  CourseModule
} from '../models/custom-learning-path';

export interface BuilderMessage {
  role: 'assistant' | 'user';
  content: string;
}

export interface BuilderDetails {
  goal: string;
  topic: string;
  level: CourseLevel | null;
  durationWeeks: number | null;
  hoursPerDay: number | null;
}

export interface CareerLearningPreferences {
  careerGoal: string | null;
  frontend: string[];
  backend: string[];
  databases: string[];
  existingSkills: string[];
}

export interface CareerBuilderDetails extends BuilderDetails {
  preferences: CareerLearningPreferences;
}


@Injectable({
  providedIn: 'root'
})
export class CourseBuilderService {

  parseGoal(message: string): BuilderDetails {
    const text = message.trim();

    return {
      goal: text,
      topic: this.extractTopic(text),
      level: this.extractLevel(text),
      durationWeeks: this.extractDuration(text),
      hoursPerDay: this.extractDailyHours(text)
    };
  }

  generateDraft(details: BuilderDetails): CourseDraft {
    if (
      !details.level ||
      !details.durationWeeks ||
      !details.hoursPerDay
    ) {
      throw new Error('Complete the course details first.');
    }

    const topic = details.topic.trim();

    if (!topic) {
      throw new Error('Enter a course topic.');
    }

    const titles = [
      `${topic} Foundations`,
      `${topic} Core Concepts`,
      `${topic} Guided Practice`,
      `${topic} Applications`,
      `${topic} Advanced Concepts`,
      `${topic} Review and Assessment`
    ];

    const modules: CourseModule[] = titles.map(
      (title, index) => ({
        id: `module-${index + 1}`,
        title,
        lessons: [
          {
            id: `lesson-${index + 1}-1`,
            title: `Introduction to ${title}`,
            completed: false,
            classroomLessonId: null
          },
          {
            id: `lesson-${index + 1}-2`,
            title: `${title} — Guided Learning`,
            completed: false,
            classroomLessonId: null
          },
          {
            id: `lesson-${index + 1}-3`,
            title: `${title} — Practice`,
            completed: false,
            classroomLessonId: null
          },
          {
            id: `lesson-${index + 1}-4`,
            title: `${title} — Assessment`,
            completed: false,
            classroomLessonId: null
          }
        ]
      })
    );

    return {
      goal: details.goal,
      topic,
      level: details.level,
      durationWeeks: details.durationWeeks,
      hoursPerDay: details.hoursPerDay,
      modules
    };
  }

  private extractLevel(text: string): CourseLevel | null {
    const lower = text.toLowerCase();

    if (/\b(intermediate)\b/.test(lower)) {
      return 'intermediate';
    }

    if (/\b(advanced)\b/.test(lower)) {
      return 'advanced';
    }

    if (
      /\bbeginner\b/.test(lower) ||
      /\bfrom scratch\b/.test(lower) ||
      /\bnew to\b/.test(lower) ||
      /\bno prior experience\b/.test(lower)
    ) {
      return 'beginner';
    }

    return null;
  }

  private extractDuration(text: string): number | null {
    const match = text.match(
      /\b(\d+(?:\.\d+)?)\s*(weeks?|wks?|months?|mos?)\b/i
    );

    if (!match) {
      return null;
    }

    const amount = Number(match[1]);
    const unit = match[2].toLowerCase();

    const weeks = /^mo/.test(unit)
      ? Math.round(amount * 4.345)
      : amount;

    return Number.isInteger(weeks) &&
      weeks >= 1 &&
      weeks <= 52
      ? weeks
      : null;
  }

  private extractDailyHours(text: string): number | null {
    const match = text.match(
      /\b(\d+(?:\.\d+)?)\s*(hours?|hrs?)\s*(?:per|a|each|every|\/)\s*day\b/i
    );

    return match ? Number(match[1]) : null;
  }

  private extractTopic(text: string): string {
    const cleaned = text.trim();

    const patterns = [
      /\b(?:want|would like|need|plan|hope)\s+to\s+(?:learn|study|master|understand|practice)\s+(.+)/i,
      /\b(?:learn|study|master|understand|practice)\s+(.+)/i,
      /\b(?:course|lessons?|training)\s+(?:on|in|about)\s+(.+)/i,
      /\b(?:prepare|study)\s+for\s+(.+)/i
    ];

    let candidate = '';

    for (const pattern of patterns) {
      const match = cleaned.match(pattern);

      if (match) {
        candidate = match[1].trim();
        break;
      }
    }

    if (!candidate) {
      return '';
    }

    candidate = candidate
      .replace(
        /\s+(?:from scratch|as a beginner|at an intermediate level|at an advanced level)\b.*$/i,
        ''
      )
      .replace(
        /\s+(?:within|in|for)\s+\d+(?:\.\d+)?\s*(?:weeks?|wks?|months?|mos?)\b.*$/i,
        ''
      )
      .replace(
        /\s+\d+(?:\.\d+)?\s*(?:hours?|hrs?)\s*(?:per|a|each|every|\/)\s*day\b.*$/i,
        ''
      )
      .replace(/\s+and\s+(?:i|my)\s+.*$/i, '')
      .replace(/[.!?]+$/, '')
      .replace(/^(?:the|a|an)\s+/i, '')
      .trim();

    // Don't infer a subject from a long or unclear sentence.
    if (
      !candidate ||
      candidate.length > 100 ||
      /\b(?:i already know|i have experience)\b/i.test(candidate)
    ) {
      return '';
    }

    return candidate;
  }


/**
 * Legacy adapter for IshChatService.
 * Universal topic parsing remains in parseGoal().
 */
parseCareerGoal(message: string): CareerBuilderDetails {
  const parsed = this.parseGoal(message);

  const matches = (
    expression: RegExp
  ): boolean => expression.test(message);

  const frontend: string[] = [];
  const backend: string[] = [];
  const databases: string[] = [];

  if (matches(/\bangular\b/i)) {
    frontend.push('Angular');
  }

  if (matches(/\breact\b/i)) {
    frontend.push('React');
  }

  if (matches(/\bvue\b/i)) {
    frontend.push('Vue');
  }

  if (matches(/\bspring[\s-]?boot\b/i)) {
    backend.push('Spring Boot');
  }

  if (matches(/\bnode(?:\.js|js)?\b/i)) {
    backend.push('Node.js');
  }

  if (matches(/\bfastapi\b/i)) {
    backend.push('FastAPI');
  }

  if (matches(/\boracle\b/i)) {
    databases.push('Oracle');
  }

  if (matches(/\bpostgres(?:ql)?\b/i)) {
    databases.push('PostgreSQL');
  }

  if (matches(/\bmysql\b/i)) {
    databases.push('MySQL');
  }

  const careerGoal =
    /\bfull[\s-]?stack\b/i.test(message)
      ? 'FULL_STACK_DEVELOPER'
      : null;

  const topic = careerGoal
    ? 'Full-Stack Development'
    : parsed.topic;

  return {
    ...parsed,
    topic,
    preferences: {
      careerGoal,
      frontend,
      backend,
      databases,
      existingSkills: []
    }
  };
}

}
