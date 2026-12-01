import { ComponentFixture, TestBed } from '@angular/core/testing';

import { LearningPreferences } from './learning-preferences';

describe('LearningPreferences', () => {
  let component: LearningPreferences;
  let fixture: ComponentFixture<LearningPreferences>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LearningPreferences],
    }).compileComponents();

    fixture = TestBed.createComponent(LearningPreferences);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
