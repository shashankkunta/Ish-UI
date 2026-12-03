import { TestBed } from '@angular/core/testing';

import { ClassroomQuestionStream } from './classroom-question-stream';

describe('ClassroomQuestionStream', () => {
  let service: ClassroomQuestionStream;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ClassroomQuestionStream);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
