import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ExamTaking } from './exam-taking';

describe('ExamTaking', () => {
  let component: ExamTaking;
  let fixture: ComponentFixture<ExamTaking>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ExamTaking],
    }).compileComponents();

    fixture = TestBed.createComponent(ExamTaking);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
