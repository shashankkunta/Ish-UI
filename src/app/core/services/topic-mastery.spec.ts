import { TestBed } from '@angular/core/testing';

import { TopicMastery } from './topic-mastery';

describe('TopicMastery', () => {
  let service: TopicMastery;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(TopicMastery);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
