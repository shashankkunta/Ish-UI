
import {
  Component,
  computed,
  inject,
  OnInit,
  signal
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import {
  Router,
  RouterLink
} from '@angular/router';
import {
  ExamService,
  ExamLearningSubject
} from '../../../core/services/exam';
import {
  AdaptiveTopicProgress,
  AdaptivePracticeTopic,
  AdaptiveExamService
} from '../../../core/services/adaptive-exam';

@Component({
  selector: 'app-adaptive-practice',
  standalone: true,
  imports: [RouterLink, MatIconModule],
  templateUrl: './adaptive-practice.html',
  styleUrl: './adaptive-practice.scss'
})
export class AdaptivePractice implements OnInit {

  private readonly router = inject(Router);

  private readonly examService = inject(ExamService);

  readonly adaptiveExamService = inject(AdaptiveExamService);

  readonly progressService = inject(AdaptiveExamService);

  readonly practiceTopics =
    this.adaptiveExamService.practiceTopics;

  readonly loading =
    this.adaptiveExamService.loading;

  readonly error =
    this.adaptiveExamService.error;

  readonly progress =
    this.progressService.progress;

  readonly progressLoading =
    this.progressService.loading;

  readonly progressError =
    this.progressService.error;

  readonly learningSubjects =
    signal<ExamLearningSubject[]>([]);

  readonly subjectNameMap = computed(() =>
    new Map<number, string>(
      this.learningSubjects().map(subject => [
        subject.id,
        subject.name
      ])
    )
  );

  readonly totalRecommendations = computed(
    () => this.practiceTopics().length
  );

  readonly lowestAccuracy = computed(() => {
    const topics = this.practiceTopics();

    return topics.length > 0
      ? Math.min(...topics.map(topic => topic.accuracy))
      : null;
  });

  readonly progressTopics = computed(
    () => this.progress()?.topics ?? []
  );

  readonly totalCompletedPractices = computed(
    () => this.progressTopics().reduce(
      (total, topic) => total + topic.practiceCount,
      0
    )
  );

  readonly improvedTopics = computed(
    () => this.progress()?.improvedTopics ?? 0
  );

  readonly masteredTopics = computed(
    () => this.progress()?.masteredTopics ?? 0
  );

  ngOnInit(): void {
    void this.loadPracticeTopics();
    void this.loadLearningSubjects();
  }

  async loadPracticeTopics(): Promise<void> {
    await Promise.all([
      this.adaptiveExamService.loadPracticeTopics(),
      this.progressService.loadProgress()
    ]);
  }

  async loadLearningSubjects(): Promise<void> {
    try {
      const subjects =
        await this.examService.getLearningSubjects();

      this.learningSubjects.set(subjects);

    } catch (error) {
      console.error(
        'Unable to load subject names:',
        error
      );
    }
  }

  getSubjectName(subjectId: number): string {
    return this.subjectNameMap().get(subjectId)
      ?? `Subject #${subjectId}`;
  }

  getDifficultyLabel(
    difficulty: AdaptivePracticeTopic['difficulty']
  ): string {

    switch (difficulty) {
      case 'EASY':
        return 'Foundation Practice';

      case 'MEDIUM':
        return 'Intermediate Practice';

      case 'HARD':
        return 'Advanced Practice';
    }
  }

  getMasteryLabel(
    masteryLevel: AdaptiveTopicProgress['masteryLevel']
  ): string {

    switch (masteryLevel) {
      case 'NEEDS_PRACTICE':
        return 'Needs Practice';

      case 'DEVELOPING':
        return 'Developing';

      case 'MASTERED':
        return 'Mastered';
    }
  }

  getProgressForTopic(
    item: AdaptivePracticeTopic
  ): AdaptiveTopicProgress | undefined {

    return this.progressTopics().find(topic =>
      topic.subjectId === item.subjectId &&
      topic.lessonId === item.lessonId &&
      topic.topic.trim().toLowerCase() ===
        item.topic.trim().toLowerCase()
    );
  }

  getProgressDifficulty(
    item: AdaptiveTopicProgress
  ): AdaptivePracticeTopic['difficulty'] {

    if (item.latestAccuracy < 50) {
      return 'EASY';
    }

    if (item.latestAccuracy < 80) {
      return 'MEDIUM';
    }

    return 'HARD';
  }

  startPractice(item: AdaptivePracticeTopic): void {
    this.navigateToPractice(
      item.subjectId,
      item.lessonId,
      item.topic,
      item.difficulty
    );
  }

  practiceAgain(item: AdaptiveTopicProgress): void {
    this.navigateToPractice(
      item.subjectId,
      item.lessonId,
      item.topic,
      this.getProgressDifficulty(item)
    );
  }

  private navigateToPractice(
    subjectId: number,
    lessonId: number | null,
    topic: string,
    difficulty: AdaptivePracticeTopic['difficulty']
  ): void {

    void this.router.navigate(['/exams/create'], {
      queryParams: {
        subjectId,
        ...(lessonId !== null ? { lessonId } : {}),
        mode: 'PRACTICE',
        difficulty,
        questionCount: 5,
        topic
      }
    });
  }
}
