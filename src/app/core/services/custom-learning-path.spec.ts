import { TestBed } from '@angular/core/testing';

import { CustomLearningPath } from './custom-learning-path';

describe('CustomLearningPath', () => {
  let service: CustomLearningPath;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(CustomLearningPath);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
