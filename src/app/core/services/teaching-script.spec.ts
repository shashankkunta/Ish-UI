import { TestBed } from '@angular/core/testing';

import { TeachingScript } from './teaching-script';

describe('TeachingScript', () => {
  let service: TeachingScript;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(TeachingScript);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
