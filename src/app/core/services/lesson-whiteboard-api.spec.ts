import { TestBed } from '@angular/core/testing';

import { LessonWhiteboardApi } from './lesson-whiteboard-api';

describe('LessonWhiteboardApi', () => {
  let service: LessonWhiteboardApi;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(LessonWhiteboardApi);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
