import { ComponentFixture, TestBed } from '@angular/core/testing';

import { SessionExpirationDialog } from './session-expiration-dialog';

describe('SessionExpirationDialog', () => {
  let component: SessionExpirationDialog;
  let fixture: ComponentFixture<SessionExpirationDialog>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SessionExpirationDialog],
    }).compileComponents();

    fixture = TestBed.createComponent(SessionExpirationDialog);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
