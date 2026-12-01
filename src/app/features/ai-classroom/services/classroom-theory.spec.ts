import { TestBed } from '@angular/core/testing';

import { ClassroomTheory } from './classroom-theory';

describe('ClassroomTheory', () => {
  let service: ClassroomTheory;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ClassroomTheory);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
