import { TestBed } from '@angular/core/testing';

import { ConnectedAccounts } from './connected-accounts';

describe('ConnectedAccounts', () => {
  let service: ConnectedAccounts;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ConnectedAccounts);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
