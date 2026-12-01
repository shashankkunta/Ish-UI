import { TestBed } from '@angular/core/testing';

import { LearningRecommendation } from './learning-recommendation';

describe('LearningRecommendation', () => {
  let service: LearningRecommendation;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(LearningRecommendation);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
