import { ComponentFixture, TestBed } from '@angular/core/testing';

import { LessonVisual } from './lesson-visual';

describe('LessonVisual', () => {
  let component: LessonVisual;
  let fixture: ComponentFixture<LessonVisual>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LessonVisual],
    }).compileComponents();

    fixture = TestBed.createComponent(LessonVisual);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
