import { TestBed } from '@angular/core/testing';

import { ProgressApi } from './progress-api';

describe('ProgressApi', () => {
  let service: ProgressApi;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ProgressApi);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
