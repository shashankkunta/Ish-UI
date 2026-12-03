import { TestBed } from '@angular/core/testing';

import { ClassroomPlayback } from './classroom-playback';

describe('ClassroomPlayback', () => {
  let service: ClassroomPlayback;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ClassroomPlayback);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
