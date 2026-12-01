import { TestBed } from '@angular/core/testing';

import { AuthBrowserLifecycle } from './auth-browser-lifecycle';

describe('AuthBrowserLifecycle', () => {
  let service: AuthBrowserLifecycle;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AuthBrowserLifecycle);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
