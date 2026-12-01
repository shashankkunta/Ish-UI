import { ComponentFixture, TestBed } from '@angular/core/testing';

import { DetailedTheory } from './detailed-theory';

describe('DetailedTheory', () => {
  let component: DetailedTheory;
  let fixture: ComponentFixture<DetailedTheory>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DetailedTheory],
    }).compileComponents();

    fixture = TestBed.createComponent(DetailedTheory);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
