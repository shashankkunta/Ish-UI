
import { Injectable, computed, inject } from '@angular/core';
import { ExamService } from './exam';

export interface TopicRecommendation {
  subject: string;
  topic: string;
  totalQuestions: number;
  incorrectAnswers: number;
  accuracy: number;
  lessonId: number | null;
  message: string;
}

const TOPIC_LESSONS: Record<string, number> = {
  'Limits': 1002,
  'Derivatives': 1001,
  'Linear Equations': 1003,
  "Newton's First Law": 2001,
  "Newton's Second Law": 2001,
  "Newton's Third Law": 2001,
  'Ionic Bonding': 3001,
  'Covalent Bonding': 3001,
  'Ions': 3001
};

@Injectable({
  providedIn: 'root'
})
export class LearningRecommendationService {
  private readonly examService = inject(ExamService);

  readonly recommendations = computed<TopicRecommendation[]>(() => {
    const attempts = this.examService.attempts();

    // Use the latest attempt per exam, avoiding
    // overweighting exams that were retaken repeatedly.
    const latestByExam = new Map<number, typeof attempts[number]>();

    for (const attempt of [...attempts].sort(
      (a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt)
    )) {
      if (!latestByExam.has(attempt.examId)) {
        latestByExam.set(attempt.examId, attempt);
      }
    }

    const topicStats = new Map<
      string,
      {
        subject: string;
        topic: string;
        total: number;
        incorrect: number;
      }
    >();

    for (const attempt of latestByExam.values()) {
      for (const result of attempt.results) {
        if (!result.topic) {
          continue;
        }

        const key = `${attempt.subject}:${result.topic}`;

        const current = topicStats.get(key) ?? {
          subject: attempt.subject,
          topic: result.topic,
          total: 0,
          incorrect: 0
        };

        current.total++;

        if (!result.isCorrect) {
          current.incorrect++;
        }

        topicStats.set(key, current);
      }
    }

    return [...topicStats.values()]
      .map(stat => {
        const accuracy = Math.round(
          ((stat.total - stat.incorrect) / stat.total) * 100
        );

        return {
          subject: stat.subject,
          topic: stat.topic,
          totalQuestions: stat.total,
          incorrectAnswers: stat.incorrect,
          accuracy,
          lessonId: TOPIC_LESSONS[stat.topic] ?? null,
          message: accuracy < 70
            ? `Review ${stat.topic} before your next exam.`
            : `You're making good progress in ${stat.topic}.`
        };
      })
      .filter(item => item.accuracy < 70)
      .sort((a, b) => a.accuracy - b.accuracy);
  });
}
