import { TestBed } from '@angular/core/testing';

import { AccountSecurity } from './account-security';

describe('AccountSecurity', () => {
  let service: AccountSecurity;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AccountSecurity);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
