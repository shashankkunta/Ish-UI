import { TestBed } from '@angular/core/testing';

import { GeminiTtsApi } from './gemini-tts-api';

describe('GeminiTtsApi', () => {
  let service: GeminiTtsApi;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(GeminiTtsApi);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
