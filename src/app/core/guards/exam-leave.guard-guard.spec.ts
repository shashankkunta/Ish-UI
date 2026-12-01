import { TestBed } from '@angular/core/testing';
import { CanActivateFn } from '@angular/router';

import { examLeaveGuardGuard } from './exam-leave.guard-guard';

describe('examLeaveGuardGuard', () => {
  const executeGuard: CanActivateFn = (...guardParameters) =>
    TestBed.runInInjectionContext(() => examLeaveGuardGuard(...guardParameters));

  beforeEach(() => {
    TestBed.configureTestingModule({});
  });

  it('should be created', () => {
    expect(executeGuard).toBeTruthy();
  });
});
