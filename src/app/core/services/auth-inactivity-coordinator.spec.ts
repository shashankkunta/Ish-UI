import { TestBed } from '@angular/core/testing';

import { AuthInactivityCoordinator } from './auth-inactivity-coordinator';

describe('AuthInactivityCoordinator', () => {
  let service: AuthInactivityCoordinator;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AuthInactivityCoordinator);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
