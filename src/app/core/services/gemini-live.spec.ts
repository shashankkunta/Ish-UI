import { TestBed } from '@angular/core/testing';

import { GeminiLive } from './gemini-live';

describe('GeminiLive', () => {
  let service: GeminiLive;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(GeminiLive);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
