import { TestBed } from '@angular/core/testing';

import { AuthCrossTab } from './auth-cross-tab';

describe('AuthCrossTab', () => {
  let service: AuthCrossTab;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AuthCrossTab);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
