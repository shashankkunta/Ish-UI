import { TestBed } from '@angular/core/testing';

import { ClassroomWorkspace } from './classroom-workspace';

describe('ClassroomWorkspace', () => {
  let service: ClassroomWorkspace;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ClassroomWorkspace);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
