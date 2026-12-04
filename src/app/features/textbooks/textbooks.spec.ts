import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Textbooks } from './textbooks';

describe('Textbooks', () => {
  let component: Textbooks;
  let fixture: ComponentFixture<Textbooks>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Textbooks],
    }).compileComponents();

    fixture = TestBed.createComponent(Textbooks);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
