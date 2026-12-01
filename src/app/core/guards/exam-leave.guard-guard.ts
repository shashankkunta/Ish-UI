
import { CanDeactivateFn } from '@angular/router';

import { ExamTaking } from '../../features/exams/exam-taking/exam-taking';

export const examLeaveGuard: CanDeactivateFn<ExamTaking> =
  component => component.canLeave();
