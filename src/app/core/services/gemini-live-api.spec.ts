import { TestBed } from '@angular/core/testing';

import { GeminiLiveApi } from './gemini-live-api';

describe('GeminiLiveApi', () => {
  let service: GeminiLiveApi;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(GeminiLiveApi);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
