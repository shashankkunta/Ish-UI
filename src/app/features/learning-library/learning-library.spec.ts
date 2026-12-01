import { ComponentFixture, TestBed } from '@angular/core/testing';

import { LearningLibrary } from './learning-library';

describe('LearningLibrary', () => {
  let component: LearningLibrary;
  let fixture: ComponentFixture<LearningLibrary>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LearningLibrary],
    }).compileComponents();

    fixture = TestBed.createComponent(LearningLibrary);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
