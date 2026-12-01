import { TestBed } from '@angular/core/testing';

import { AdaptiveExam } from './adaptive-exam';

describe('AdaptiveExam', () => {
  let service: AdaptiveExam;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AdaptiveExam);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
