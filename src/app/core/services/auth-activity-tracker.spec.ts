import { TestBed } from '@angular/core/testing';

import { AuthActivityTracker } from './auth-activity-tracker';

describe('AuthActivityTracker', () => {
  let service: AuthActivityTracker;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AuthActivityTracker);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
