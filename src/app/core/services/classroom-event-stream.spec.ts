import { TestBed } from '@angular/core/testing';

import { ClassroomEventStream } from './classroom-event-stream';

describe('ClassroomEventStream', () => {
  let service: ClassroomEventStream;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ClassroomEventStream);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
