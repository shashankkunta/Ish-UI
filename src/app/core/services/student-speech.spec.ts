import { TestBed } from '@angular/core/testing';

import { StudentSpeech } from './student-speech';

describe('StudentSpeech', () => {
  let service: StudentSpeech;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(StudentSpeech);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
