import { TestBed } from '@angular/core/testing';

import { LessonCodeApi } from './lesson-code-api';

describe('LessonCodeApi', () => {
  let service: LessonCodeApi;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(LessonCodeApi);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
