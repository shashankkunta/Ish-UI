import {
  ComponentFixture,
  TestBed
} from '@angular/core/testing';

import {
  HttpErrorResponse
} from '@angular/common/http';

import {
  of,
  Subject,
  throwError
} from 'rxjs';

import {
  vi
} from 'vitest';

import {
  ClassroomPreparation
} from './classroom-preparation';

import {
  LessonGenerationApiService
} from '../../../core/services/lesson-generation-api';

import {
  LessonGenerationStatusResponse
} from '../../../core/models/lesson-generation';

describe('ClassroomPreparation', () => {

  let component: ClassroomPreparation;

  let fixture: ComponentFixture<ClassroomPreparation>;

  const api = {

    startGeneration: vi.fn(),

    getGenerationStatus: vi.fn(),

    retryGeneration: vi.fn()
  };

  const notStarted: LessonGenerationStatusResponse = {

    lessonId: 123,

    planId: null,

    status: 'NOT_STARTED',

    totalSections: 0,

    completedSections: 0,

    pendingSections: 0,

    generatingSections: 0,

    failedSections: 0,

    progressPercentage: 0,

    ready: false,

    canRetry: true,

    message: 'Generation has not started'
  };

  const generating: LessonGenerationStatusResponse = {

    ...notStarted,

    planId: 15,

    status: 'GENERATING',

    totalSections: 8,

    completedSections: 4,

    pendingSections: 3,

    generatingSections: 1,

    progressPercentage: 50,

    canRetry: false,

    message: 'Preparing teaching content'
  };

  const ready: LessonGenerationStatusResponse = {

    ...generating,

    status: 'READY',

    completedSections: 8,

    pendingSections: 0,

    generatingSections: 0,

    progressPercentage: 100,

    ready: true,

    canRetry: false,

    message: 'Your classroom is ready'
  };

  const interrupted: LessonGenerationStatusResponse = {

    ...generating,

    status: 'RETRY_REQUIRED',

    generatingSections: 0,

    failedSections: 1,

    canRetry: true,

    message: 'Classroom preparation interrupted'
  };

  beforeEach(async () => {

    vi.useFakeTimers();

    api.startGeneration.mockReset();

    api.getGenerationStatus.mockReset();

    api.retryGeneration.mockReset();

    api.getGenerationStatus.mockReturnValue(
      of(generating)
    );

    api.startGeneration.mockReturnValue(
      of(generating)
    );

    api.retryGeneration.mockReturnValue(
      of(generating)
    );

    await TestBed.configureTestingModule({

      imports: [
        ClassroomPreparation
      ],

      providers: [
        {
          provide: LessonGenerationApiService,
          useValue: api
        }
      ]

    }).compileComponents();

    fixture = TestBed.createComponent(
      ClassroomPreparation
    );

    component = fixture.componentInstance;

    fixture.componentRef.setInput(
      'lessonId',
      123
    );

    fixture.componentRef.setInput(
      'lessonTitle',
      'Object-Oriented Programming'
    );
  });

  afterEach(() => {

    fixture?.destroy();

    vi.clearAllTimers();

    vi.useRealTimers();
  });

  it('should create the component', () => {

    fixture.detectChanges();

    expect(component).toBeTruthy();
  });

  it('should start generation for a new classroom', () => {

    api.getGenerationStatus.mockReturnValue(
      of(notStarted)
    );

    fixture.detectChanges();

    expect(api.getGenerationStatus)
      .toHaveBeenCalledWith(123);

    expect(api.startGeneration)
      .toHaveBeenCalledWith(123);

    expect(component.generationStatus()?.status)
      .toBe('GENERATING');
  });

  it('should reuse an active generation job', () => {

    fixture.detectChanges();

    expect(api.startGeneration)
      .not.toHaveBeenCalled();

    expect(component.isGenerating())
      .toBe(true);
  });

  it('should display actual section progress', () => {

    fixture.detectChanges();

    expect(component.progressPercentage())
      .toBe(50);

    expect(component.completedSections())
      .toBe(4);

    expect(component.totalSections())
      .toBe(8);

    expect(component.generatingSections())
      .toBe(1);

    expect(component.pendingSections())
      .toBe(3);
  });

  it('should poll every three seconds', () => {

    fixture.detectChanges();

    expect(api.getGenerationStatus)
      .toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(2999);

    expect(api.getGenerationStatus)
      .toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);

    expect(api.getGenerationStatus)
      .toHaveBeenCalledTimes(2);
  });

  it('should not overlap polling requests', () => {

    const pendingResponse =
      new Subject<LessonGenerationStatusResponse>();

    api.getGenerationStatus
      .mockReturnValueOnce(of(generating))
      .mockReturnValueOnce(pendingResponse);

    fixture.detectChanges();

    vi.advanceTimersByTime(3000);

    expect(api.getGenerationStatus)
      .toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(9000);

    expect(api.getGenerationStatus)
      .toHaveBeenCalledTimes(2);

    pendingResponse.next(generating);

    pendingResponse.complete();

    vi.advanceTimersByTime(3000);

    expect(api.getGenerationStatus)
      .toHaveBeenCalledTimes(3);
  });

  it('should emit ready when publication completes', () => {

    const readySpy = vi.spyOn(
      component.ready,
      'emit'
    );

    api.getGenerationStatus
      .mockReturnValueOnce(of(generating))
      .mockReturnValueOnce(of(ready));

    fixture.detectChanges();

    vi.advanceTimersByTime(3000);

    expect(component.isReady())
      .toBe(true);

    expect(component.progressPercentage())
      .toBe(100);

    expect(readySpy)
      .toHaveBeenCalledWith(123);

    vi.advanceTimersByTime(9000);

    expect(api.getGenerationStatus)
      .toHaveBeenCalledTimes(2);
  });

  it('should immediately emit ready for an existing classroom', () => {

    const readySpy = vi.spyOn(
      component.ready,
      'emit'
    );

    api.getGenerationStatus.mockReturnValue(
      of(ready)
    );

    fixture.detectChanges();

    expect(readySpy)
      .toHaveBeenCalledWith(123);

    expect(api.startGeneration)
      .not.toHaveBeenCalled();
  });

  it('should allow retry for interrupted generation', () => {

    api.getGenerationStatus.mockReturnValue(
      of(interrupted)
    );

    fixture.detectChanges();

    expect(component.hasError())
      .toBe(true);

    expect(component.canRetry())
      .toBe(true);

    component.retry();

    expect(api.retryGeneration)
      .toHaveBeenCalledWith(123);

    expect(component.isGenerating())
      .toBe(true);
  });

  it('should stop polling when generation requires recovery', () => {

    api.getGenerationStatus.mockReturnValue(

      of({

        ...interrupted,

        status: 'RETRY_LIMIT_REACHED',

        canRetry: false
      })
    );

    fixture.detectChanges();

    expect(component.hasError())
      .toBe(true);

    expect(component.canRetry())
      .toBe(false);

    vi.advanceTimersByTime(12000);

    expect(api.getGenerationStatus)
      .toHaveBeenCalledTimes(1);
  });

  it('should handle backend connection errors', () => {

    api.getGenerationStatus.mockReturnValue(

      throwError(() =>

        new HttpErrorResponse({
          status: 0
        })
      )
    );

    fixture.detectChanges();

    expect(component.hasError())
      .toBe(true);

    expect(component.canRetry())
      .toBe(true);

    expect(component.errorMessage())
      .toContain('Unable to connect');
  });

  it('should not allow retry after unauthorized access', () => {

    api.getGenerationStatus.mockReturnValue(

      throwError(() =>

        new HttpErrorResponse({
          status: 401
        })
      )
    );

    fixture.detectChanges();

    expect(component.hasError())
      .toBe(true);

    expect(component.canRetry())
      .toBe(false);
  });

  it('should handle structured generation conflicts', () => {

    api.getGenerationStatus.mockReturnValue(
      of(notStarted)
    );

    api.startGeneration.mockReturnValue(

      throwError(() =>

        new HttpErrorResponse({

          status: 409,

          error: {

            ...interrupted,

            status: 'RETRY_LIMIT_REACHED',

            canRetry: false
          }
        })
      )
    );

    fixture.detectChanges();

    expect(component.generationStatus()?.status)
      .toBe('RETRY_LIMIT_REACHED');

    expect(component.canRetry())
      .toBe(false);
  });

  it('should stop polling when the component is destroyed', () => {

    fixture.detectChanges();

    expect(api.getGenerationStatus)
      .toHaveBeenCalledTimes(1);

    fixture.destroy();

    vi.advanceTimersByTime(12000);

    expect(api.getGenerationStatus)
      .toHaveBeenCalledTimes(1);
  });

  it('should load the new classroom when lesson ID changes', () => {

    fixture.detectChanges();

    api.getGenerationStatus.mockReturnValue(

      of({
        ...generating,
        lessonId: 456
      })
    );

    fixture.componentRef.setInput(
      'lessonId',
      456
    );

    fixture.detectChanges();

    expect(api.getGenerationStatus)
      .toHaveBeenLastCalledWith(456);

    expect(component.generationStatus()?.lessonId)
      .toBe(456);
  });
});