import { TestBed } from '@angular/core/testing';

import { StudentEnrollment } from './student-enrollment';

describe('StudentEnrollment', () => {
  let service: StudentEnrollment;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(StudentEnrollment);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
