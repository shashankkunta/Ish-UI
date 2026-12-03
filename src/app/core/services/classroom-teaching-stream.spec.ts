import { TestBed } from '@angular/core/testing';

import { ClassroomTeachingStream } from './classroom-teaching-stream';

describe('ClassroomTeachingStream', () => {
  let service: ClassroomTeachingStream;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ClassroomTeachingStream);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
