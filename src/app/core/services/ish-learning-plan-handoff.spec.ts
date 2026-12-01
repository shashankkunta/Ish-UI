import { TestBed } from '@angular/core/testing';

import { IshLearningPlanHandoff } from './ish-learning-plan-handoff';

describe('IshLearningPlanHandoff', () => {
  let service: IshLearningPlanHandoff;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(IshLearningPlanHandoff);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
