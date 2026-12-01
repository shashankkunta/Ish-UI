import { ComponentFixture, TestBed } from '@angular/core/testing';

import { KnowledgeCheck } from './knowledge-check';

describe('KnowledgeCheck', () => {
  let component: KnowledgeCheck;
  let fixture: ComponentFixture<KnowledgeCheck>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [KnowledgeCheck],
    }).compileComponents();

    fixture = TestBed.createComponent(KnowledgeCheck);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
