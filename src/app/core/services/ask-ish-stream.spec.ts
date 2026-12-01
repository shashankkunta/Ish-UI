import { TestBed } from '@angular/core/testing';

import { AskIshStream } from './ask-ish-stream';

describe('AskIshStream', () => {
  let service: AskIshStream;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AskIshStream);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
