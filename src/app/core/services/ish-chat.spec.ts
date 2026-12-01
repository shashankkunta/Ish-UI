import { TestBed } from '@angular/core/testing';

import { IshChat } from './ish-chat';

describe('IshChat', () => {
  let service: IshChat;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(IshChat);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
