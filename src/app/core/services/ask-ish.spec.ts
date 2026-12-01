import { TestBed } from '@angular/core/testing';

import { AskIsh } from './ask-ish';

describe('AskIsh', () => {
  let service: AskIsh;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AskIsh);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
