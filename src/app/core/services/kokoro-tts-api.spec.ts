import { TestBed } from '@angular/core/testing';

import { KokoroTtsApi } from './kokoro-tts-api';

describe('KokoroTtsApi', () => {
  let service: KokoroTtsApi;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(KokoroTtsApi);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
