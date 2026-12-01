import { TestBed } from '@angular/core/testing';

import { TeacherVoice } from './teacher-voice';

describe('TeacherVoice', () => {
  let service: TeacherVoice;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(TeacherVoice);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
