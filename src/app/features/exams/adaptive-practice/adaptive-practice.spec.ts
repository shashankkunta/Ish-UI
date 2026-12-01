import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AdaptivePractice } from './adaptive-practice';

describe('AdaptivePractice', () => {
  let component: AdaptivePractice;
  let fixture: ComponentFixture<AdaptivePractice>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdaptivePractice],
    }).compileComponents();

    fixture = TestBed.createComponent(AdaptivePractice);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
