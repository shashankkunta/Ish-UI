import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MonacoWorkspace } from './monaco-workspace';

describe('MonacoWorkspace', () => {
  let component: MonacoWorkspace;
  let fixture: ComponentFixture<MonacoWorkspace>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MonacoWorkspace],
    }).compileComponents();

    fixture = TestBed.createComponent(MonacoWorkspace);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
