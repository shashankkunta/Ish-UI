import { TestBed } from '@angular/core/testing';

import { IshNavigation } from './ish-navigation';

describe('IshNavigation', () => {
  let service: IshNavigation;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(IshNavigation);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
