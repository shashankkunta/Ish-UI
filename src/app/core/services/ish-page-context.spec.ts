import { TestBed } from '@angular/core/testing';

import { IshPageContext } from './ish-page-context';

describe('IshPageContext', () => {
  let service: IshPageContext;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(IshPageContext);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
