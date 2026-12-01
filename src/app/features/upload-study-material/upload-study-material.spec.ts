import { ComponentFixture, TestBed } from '@angular/core/testing';

import { UploadStudyMaterial } from './upload-study-material';

describe('UploadStudyMaterial', () => {
  let component: UploadStudyMaterial;
  let fixture: ComponentFixture<UploadStudyMaterial>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [UploadStudyMaterial],
    }).compileComponents();

    fixture = TestBed.createComponent(UploadStudyMaterial);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
