
import {
  Injectable,
  inject,
  signal
} from '@angular/core';

import {
  ChapterLearning
} from '../../../core/services/chapter-learning';

import {
  TeacherVoice
} from '../../../core/services/teacher-voice';

import type {
  LessonTheoryResponse
} from '../../../core/models/lesson-theory';

@Injectable({
  providedIn: 'root'
})
export class ClassroomTheory {

  private readonly learning = inject(ChapterLearning);
  private readonly teacherVoice = inject(TeacherVoice);

  // ==================================================
  // STATE
  // ==================================================

  private readonly savingState = signal(false);
  private readonly errorState = signal('');
  private readonly successState = signal('');

  readonly saving = this.savingState.asReadonly();
  readonly error = this.errorState.asReadonly();
  readonly success = this.successState.asReadonly();

  // ==================================================
  // DETAILED THEORY NARRATION
  // ==================================================

  buildTeachingSentences(
    theory: LessonTheoryResponse
  ): string[] {

    const content = theory.content;

    const sections: string[] = [

      `Now, let us explore ${theory.title} in greater detail.`,

      content.introduction,

      content.theory,

      'Let us understand why this concept matters.',

      content.whyItMatters,

      'Next, let us understand how it works.',

      content.howItWorks,

      'Consider this real-world analogy.',

      content.realWorldAnalogy
    ];

    // Explain examples without reading raw source code aloud.

    content.examples.forEach((example, index) => {

      sections.push(
        `Let us look at example number ${index + 1}.`,
        example.title,
        example.explanation
      );

    });

    // Explain common mistakes.

    if (content.commonMistakes.length > 0) {

      sections.push(
        'Here are some common mistakes you should avoid.'
      );

      sections.push(...content.commonMistakes);

    }

    // Finish with important takeaways.

    if (content.keyTakeaways.length > 0) {

      sections.push(
        'Before we finish, let us review the key takeaways.'
      );

      sections.push(...content.keyTakeaways);

    }

    sections.push(
      'This completes our detailed explanation.',
      'You can now explore the practice questions or continue your original lesson.'
    );

    return sections
      .filter(section => section.trim().length > 0)
      .flatMap(section =>
        this.teacherVoice.splitSentences(section.trim())
      )
      .map(sentence => sentence.trim())
      .filter(sentence => sentence.length > 0);
  }

  // ==================================================
  // NOTE FORMATTING
  // ==================================================

  buildNoteTitle(
    theory: LessonTheoryResponse
  ): string {

    const title = `Detailed Theory: ${theory.title}`;

    return title.slice(0, 150);
  }

  buildNoteContent(
    theory: LessonTheoryResponse
  ): string {

    const content = theory.content;

    const sections: string[] = [

      theory.title,

      'INTRODUCTION',
      content.introduction,

      'DETAILED THEORY',
      content.theory,

      'WHY IT MATTERS',
      content.whyItMatters,

      'HOW IT WORKS',
      content.howItWorks,

      'REAL-WORLD ANALOGY',
      content.realWorldAnalogy
    ];

    // ==================================================
    // EXAMPLES
    // ==================================================

    if (content.examples.length > 0) {

      sections.push('WORKED EXAMPLES');

      content.examples.forEach((example, index) => {

        sections.push(
          `${index + 1}. ${example.title}`,
          example.explanation
        );

        if (example.code?.trim()) {

          sections.push(
            `Code (${example.language || 'text'}):`,
            example.code
          );

        }

      });

    }

    // ==================================================
    // COMMON MISTAKES
    // ==================================================

    if (content.commonMistakes.length > 0) {

      sections.push('COMMON MISTAKES');

      content.commonMistakes.forEach((mistake, index) => {

        sections.push(
          `${index + 1}. ${mistake}`
        );

      });

    }

    // ==================================================
    // KEY TAKEAWAYS
    // ==================================================

    if (content.keyTakeaways.length > 0) {

      sections.push('KEY TAKEAWAYS');

      content.keyTakeaways.forEach((takeaway, index) => {

        sections.push(
          `${index + 1}. ${takeaway}`
        );

      });

    }

    // ==================================================
    // PRACTICE QUESTIONS
    // ==================================================

    if (content.practiceQuestions.length > 0) {

      sections.push('PRACTICE QUESTIONS');

      content.practiceQuestions.forEach((question, index) => {

        sections.push(
          `Question ${index + 1}: ${question.question}`,
          `Answer: ${question.answer}`
        );

      });

    }

    return sections
      .filter(section => section.trim().length > 0)
      .join('\n\n');
  }

  // ==================================================
  // SAVE THEORY TO EXISTING CHAPTER NOTES
  // ==================================================

  async saveToNotes(
    chapterId: number,
    theory: LessonTheoryResponse
  ): Promise<boolean> {

    if (this.savingState()) {
      return false;
    }

    this.clearFeedback();

    if (
      !Number.isInteger(chapterId) ||
      chapterId <= 0
    ) {

      this.errorState.set(
        'Unable to identify the current chapter.'
      );

      return false;
    }

    const title = this.buildNoteTitle(theory);
    const content = this.buildNoteContent(theory);

    this.savingState.set(true);

    try {

      // Load existing notes before checking duplicates.

      await this.learning.loadNotes(chapterId);

      const existingNote = this.learning.notes().find(
        note =>
          note.chapterId === chapterId &&
          note.title === title &&
          note.content === content
      );

      if (existingNote) {

        this.successState.set(
          'This detailed theory is already saved in My Notes.'
        );

        return true;
      }

      await this.learning.addNote(
        chapterId,
        title,
        content
      );

      this.successState.set(
        'Detailed theory saved successfully to My Notes.'
      );

      return true;

    } catch (error) {

      console.error(
        '[ClassroomTheory] Unable to save theory:',
        error
      );

      this.errorState.set(
        'Unable to save detailed theory. Please try again.'
      );

      return false;

    } finally {

      this.savingState.set(false);

    }
  }

  // ==================================================
  // FEEDBACK
  // ==================================================

  clearFeedback(): void {

    this.errorState.set('');
    this.successState.set('');

  }

}
