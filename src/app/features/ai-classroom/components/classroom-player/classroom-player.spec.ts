import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ClassroomPlayer } from './classroom-player';

describe('ClassroomPlayer', () => {
  let component: ClassroomPlayer;
  let fixture: ComponentFixture<ClassroomPlayer>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ClassroomPlayer],
    }).compileComponents();

    fixture = TestBed.createComponent(ClassroomPlayer);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
