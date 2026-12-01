import { TestBed } from '@angular/core/testing';

import { CodingPracticeApi } from './coding-practice-api';

describe('CodingPracticeApi', () => {
  let service: CodingPracticeApi;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(CodingPracticeApi);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
