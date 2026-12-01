import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TopicMastery } from './topic-mastery';

describe('TopicMastery', () => {
  let component: TopicMastery;
  let fixture: ComponentFixture<TopicMastery>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TopicMastery],
    }).compileComponents();

    fixture = TestBed.createComponent(TopicMastery);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
