import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ChapterTimeline } from './chapter-timeline';

describe('ChapterTimeline', () => {
  let component: ChapterTimeline;
  let fixture: ComponentFixture<ChapterTimeline>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ChapterTimeline],
    }).compileComponents();

    fixture = TestBed.createComponent(ChapterTimeline);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
