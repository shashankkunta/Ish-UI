import { TestBed } from '@angular/core/testing';

import { ChapterLearning } from './chapter-learning';

describe('ChapterLearning', () => {
  let service: ChapterLearning;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ChapterLearning);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
