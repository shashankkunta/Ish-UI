import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IshAssistant } from './ish-assistant';

describe('IshAssistant', () => {
  let component: IshAssistant;
  let fixture: ComponentFixture<IshAssistant>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [IshAssistant],
    }).compileComponents();

    fixture = TestBed.createComponent(IshAssistant);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
