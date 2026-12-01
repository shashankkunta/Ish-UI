import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ChapterNotes } from './chapter-notes';

describe('ChapterNotes', () => {
  let component: ChapterNotes;
  let fixture: ComponentFixture<ChapterNotes>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ChapterNotes],
    }).compileComponents();

    fixture = TestBed.createComponent(ChapterNotes);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
