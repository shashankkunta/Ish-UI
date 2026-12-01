import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AiClassroom } from './ai-classroom';

describe('AiClassroom', () => {
  let component: AiClassroom;
  let fixture: ComponentFixture<AiClassroom>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AiClassroom],
    }).compileComponents();

    fixture = TestBed.createComponent(AiClassroom);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
