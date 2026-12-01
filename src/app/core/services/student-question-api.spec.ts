import { TestBed } from '@angular/core/testing';

import { StudentQuestionApi } from './student-question-api';

describe('StudentQuestionApi', () => {
  let service: StudentQuestionApi;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(StudentQuestionApi);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
