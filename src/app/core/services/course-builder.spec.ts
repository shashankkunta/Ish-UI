import { TestBed } from '@angular/core/testing';

import { CourseBuilder } from './course-builder';

describe('CourseBuilder', () => {
  let service: CourseBuilder;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(CourseBuilder);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
