import { TestBed } from '@angular/core/testing';

import { AuthActivityReporter } from './auth-activity-reporter';

describe('AuthActivityReporter', () => {
  let service: AuthActivityReporter;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AuthActivityReporter);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
