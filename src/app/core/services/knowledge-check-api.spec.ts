import { TestBed } from '@angular/core/testing';

import { KnowledgeCheckApi } from './knowledge-check-api';

describe('KnowledgeCheckApi', () => {
  let service: KnowledgeCheckApi;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(KnowledgeCheckApi);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
