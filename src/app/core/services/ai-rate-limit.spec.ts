import { TestBed } from '@angular/core/testing';

import { AiRateLimit } from './ai-rate-limit';

describe('AiRateLimit', () => {
  let service: AiRateLimit;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AiRateLimit);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
