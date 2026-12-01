import { TestBed } from '@angular/core/testing';

import { AuthInactivityMonitor } from './auth-inactivity-monitor';

describe('AuthInactivityMonitor', () => {
  let service: AuthInactivityMonitor;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AuthInactivityMonitor);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
