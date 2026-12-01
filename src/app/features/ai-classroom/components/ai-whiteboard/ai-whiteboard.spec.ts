import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AiWhiteboard } from './ai-whiteboard';

describe('AiWhiteboard', () => {
  let component: AiWhiteboard;
  let fixture: ComponentFixture<AiWhiteboard>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AiWhiteboard],
    }).compileComponents();

    fixture = TestBed.createComponent(AiWhiteboard);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
