import { TestBed } from '@angular/core/testing';

import { AuthRefreshScheduler } from './auth-refresh-scheduler';

describe('AuthRefreshScheduler', () => {
  let service: AuthRefreshScheduler;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AuthRefreshScheduler);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
