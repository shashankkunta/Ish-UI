import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AiPreferences } from './ai-preferences';

describe('AiPreferences', () => {
  let component: AiPreferences;
  let fixture: ComponentFixture<AiPreferences>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AiPreferences],
    }).compileComponents();

    fixture = TestBed.createComponent(AiPreferences);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
