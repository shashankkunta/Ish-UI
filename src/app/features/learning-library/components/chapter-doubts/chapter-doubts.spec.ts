import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ChapterDoubts } from './chapter-doubts';

describe('ChapterDoubts', () => {
  let component: ChapterDoubts;
  let fixture: ComponentFixture<ChapterDoubts>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ChapterDoubts],
    }).compileComponents();

    fixture = TestBed.createComponent(ChapterDoubts);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
