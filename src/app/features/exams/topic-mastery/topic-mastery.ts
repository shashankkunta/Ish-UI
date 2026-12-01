
import {
  Component,
  inject,
  signal,
  OnInit
} from '@angular/core';
import {
  ExamService
} from './../../../core/services/exam';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { BackButton } from '../../../shared/components/back-button/back-button';
import {
  TopicMasteryService,
  MasteryLevel
} from '../../../core/services/topic-mastery';

@Component({
  selector: 'app-topic-mastery',
  standalone: true,
  imports: [RouterLink, MatIcon, BackButton],
  templateUrl: './topic-mastery.html',
  styleUrl: './topic-mastery.scss'
})
export class TopicMasteryPage implements OnInit {

  readonly masteryService =
    inject(TopicMasteryService);

  readonly topics = this.masteryService.mastery;

  readonly loading = this.masteryService.loading;

  readonly error = this.masteryService.error;

  ngOnInit(): void {
    void this.masteryService.loadMastery();
  }

  getLevelLabel(level: MasteryLevel): string {
    switch (level) {
      case 'mastered':
        return 'Mastered';
      case 'developing':
        return 'Developing';
      case 'needs-practice':
        return 'Needs Practice';
      default:
        return 'Not Assessed';
    }
  }


private readonly examService =
  inject(ExamService);

private readonly subjectNames =
  signal<Map<number, string>>(new Map());

async loadSubjectNames(): Promise<void> {
  try {
    const subjects =
      await this.examService.getLearningSubjects();

    this.subjectNames.set(
      new Map(
        subjects.map(subject => [
          subject.id,
          subject.name
        ])
      )
    );
  } catch (error) {
    console.error(
      'Unable to load subject names:',
      error
    );
  }
}

}
