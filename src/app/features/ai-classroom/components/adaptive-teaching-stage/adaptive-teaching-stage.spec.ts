import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AdaptiveTeachingStage } from './adaptive-teaching-stage';

describe('AdaptiveTeachingStage', () => {
  let component: AdaptiveTeachingStage;
  let fixture: ComponentFixture<AdaptiveTeachingStage>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdaptiveTeachingStage],
    }).compileComponents();

    fixture = TestBed.createComponent(AdaptiveTeachingStage);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
