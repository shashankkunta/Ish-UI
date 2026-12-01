import { TestBed } from '@angular/core/testing';

import { LessonGenerationApi } from './lesson-generation-api';

describe('LessonGenerationApi', () => {
  let service: LessonGenerationApi;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(LessonGenerationApi);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
