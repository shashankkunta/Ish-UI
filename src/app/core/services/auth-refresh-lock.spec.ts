import { TestBed } from '@angular/core/testing';

import { AuthRefreshLock } from './auth-refresh-lock';

describe('AuthRefreshLock', () => {
  let service: AuthRefreshLock;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AuthRefreshLock);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
