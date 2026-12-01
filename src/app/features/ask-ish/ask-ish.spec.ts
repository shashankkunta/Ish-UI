import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AskIsh } from './ask-ish';

describe('AskIsh', () => {
  let component: AskIsh;
  let fixture: ComponentFixture<AskIsh>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AskIsh],
    }).compileComponents();

    fixture = TestBed.createComponent(AskIsh);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
