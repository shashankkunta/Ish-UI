import { TestBed } from '@angular/core/testing';

import { BackendExamService } from './backend-exam-service';

describe('BackendExamService', () => {
  let service: BackendExamService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(BackendExamService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
