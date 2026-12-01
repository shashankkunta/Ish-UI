import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked
} from '@angular/core';

import {
  HttpErrorResponse
} from '@angular/common/http';

import {
  MatIconModule
} from '@angular/material/icon';

import {
  Observable,
  Subscription,
  EMPTY,
  timer,
  of,
  throwError,
  catchError,
  expand,
  switchMap
} from 'rxjs';

import {
  LessonGenerationApiService
} from '../../../core/services/lesson-generation-api';

import {
  LessonGenerationStatusResponse
} from '../../../core/models/lesson-generation';

@Component({
  selector: 'app-classroom-preparation',
  standalone: true,
  imports: [
    MatIconModule
  ],
  templateUrl: './classroom-preparation.html',
  styleUrl: './classroom-preparation.scss'
})
export class ClassroomPreparation {

  private readonly generationApi =
    inject(LessonGenerationApiService);

  private readonly pollingInterval = 3000;

  private generationSubscription:
    Subscription | null = null;

  // ============================================
  // INPUTS AND OUTPUTS
  // ============================================

  readonly lessonId = input.required<number>();

  readonly lessonTitle = input<string>('');

  readonly ready = output<number>();

  // ============================================
  // COMPONENT STATE
  // ============================================

  readonly generationStatus =
    signal<LessonGenerationStatusResponse | null>(
      null
    );

  readonly loading = signal(false);

  readonly errorMessage = signal('');

  readonly requestErrorRetryable = signal(false);

  // ============================================
  // COMPUTED STATE
  // ============================================

  readonly progressPercentage = computed(() => {

    const percentage =
      this.generationStatus()?.progressPercentage ?? 0;

    return Math.max(
      0,
      Math.min(100, percentage)
    );
  });

  readonly totalSections = computed(() =>
    this.generationStatus()?.totalSections ?? 0
  );

  readonly completedSections = computed(() =>
    this.generationStatus()?.completedSections ?? 0
  );

  readonly generatingSections = computed(() =>
    this.generationStatus()?.generatingSections ?? 0
  );

  readonly pendingSections = computed(() =>
    this.generationStatus()?.pendingSections ?? 0
  );

  readonly failedSections = computed(() =>
    this.generationStatus()?.failedSections ?? 0
  );

  readonly isReady = computed(() =>
    this.generationStatus()?.ready === true
  );

  readonly isPlanning = computed(() => {

    const status = this.generationStatus()?.status;

    return !status ||
      status === 'NOT_STARTED' ||
      status === 'QUEUED' ||
      status === 'PLANNING';
  });

  readonly isGenerating = computed(() =>
    this.generationStatus()?.status === 'GENERATING'
  );

  readonly isPublishing = computed(() =>
    this.generationStatus()?.status === 'PUBLISHING'
  );

  readonly isFailed = computed(() => {

    const status = this.generationStatus()?.status;

    return status === 'FAILED' ||
      status === 'RETRY_REQUIRED' ||
      status === 'RETRY_LIMIT_REACHED';
  });

  readonly hasError = computed(() =>
    !!this.errorMessage() || this.isFailed()
  );

  readonly canRetry = computed(() => {

    if (this.loading()) {
      return false;
    }

    if (this.errorMessage()) {
      return this.requestErrorRetryable();
    }

    return this.generationStatus()?.canRetry === true;
  });

  readonly planPrepared = computed(() =>
    this.generationStatus()?.planId != null ||
    this.isReady()
  );

  readonly contentPrepared = computed(() =>
    this.isReady() ||
    (
      this.totalSections() > 0 &&
      this.completedSections() === this.totalSections()
    )
  );

  readonly statusTitle = computed(() => {

    if (this.errorMessage()) {
      return 'Unable to retrieve classroom status';
    }

    switch (this.generationStatus()?.status) {

      case 'QUEUED':
        return 'Your classroom is in the queue';

      case 'PLANNING':
        return 'Organizing your lesson';

      case 'GENERATING':
        return 'Preparing teaching content';

      case 'PUBLISHING':
        return 'Finalizing your classroom';

      case 'READY':
        return 'Your classroom is ready';

      case 'RETRY_REQUIRED':
        return 'Classroom preparation interrupted';

      case 'RETRY_LIMIT_REACHED':
        return 'Classroom preparation needs recovery';

      case 'FAILED':
        return 'Unable to prepare your classroom';

      default:
        return 'Preparing your classroom';
    }
  });

  readonly statusMessage = computed(() => {

    if (this.errorMessage()) {
      return this.errorMessage();
    }

    return this.generationStatus()?.message ??
      'Ish is preparing your personalized learning experience.';
  });

  // ============================================
  // INITIALIZATION AND CLEANUP
  // ============================================

  constructor() {

    effect(onCleanup => {

      const lessonId = this.lessonId();

      untracked(() => {

        this.stopPolling();

        this.generationStatus.set(null);

        this.errorMessage.set('');

        this.requestErrorRetryable.set(false);

        this.initializeGeneration(lessonId);
      });

      onCleanup(() => {
        this.stopPolling();
      });
    });
  }

  // ============================================
  // INITIALIZE CLASSROOM GENERATION
  // ============================================

  private initializeGeneration(
    lessonId: number
  ): void {

    if (!Number.isSafeInteger(lessonId) || lessonId <= 0) {

      this.loading.set(false);

      this.errorMessage.set('Invalid classroom lesson ID.');

      this.requestErrorRetryable.set(false);

      return;
    }

    const request = this.generationApi
      .getGenerationStatus(lessonId)
      .pipe(

        switchMap(status => {

          if (status.status === 'NOT_STARTED') {

            return this.generationApi
              .startGeneration(lessonId)
              .pipe(
                catchError(error =>
                  this.recoverStatusResponse(error)
                )
              );
          }

          return of(status);
        })
      );

    this.beginPolling(
      lessonId,
      request
    );
  }

  // ============================================
  // START OR RESUME POLLING
  // ============================================

  private beginPolling(

    lessonId: number,

    initialRequest:
      Observable<LessonGenerationStatusResponse>

  ): void {

    this.stopPolling();

    this.loading.set(true);

    this.errorMessage.set('');

    this.requestErrorRetryable.set(false);

    this.generationSubscription = initialRequest
      .pipe(

        expand(status => {

          if (!this.shouldContinuePolling(status)) {
            return EMPTY;
          }

          return timer(this.pollingInterval)
            .pipe(

              switchMap(() =>
                this.generationApi
                  .getGenerationStatus(lessonId)
              )
            );
        }, 1)
      )
      .subscribe({

        next: status => {

          if (this.lessonId() !== lessonId) {
            return;
          }

          this.generationStatus.set(status);

          this.loading.set(false);

          this.errorMessage.set('');

          if (status.ready) {

            this.ready.emit(lessonId);
          }
        },

        error: error => {

          if (this.lessonId() !== lessonId) {
            return;
          }

          this.loading.set(false);

          this.handleRequestError(error);
        },

        complete: () => {

          if (this.lessonId() === lessonId) {
            this.loading.set(false);
          }
        }
      });
  }

  // ============================================
  // CHECK WHETHER GENERATION IS ACTIVE
  // ============================================

  private shouldContinuePolling(
    status: LessonGenerationStatusResponse
  ): boolean {

    if (status.ready) {
      return false;
    }

    return status.status === 'QUEUED' ||
      status.status === 'PLANNING' ||
      status.status === 'GENERATING' ||
      status.status === 'PUBLISHING';
  }

  // ============================================
  // RETRY CLASSROOM PREPARATION
  // ============================================

  retry(): void {

    if (!this.canRetry()) {
      return;
    }

    const lessonId = this.lessonId();

    // A network failure does not necessarily mean
    // background generation has stopped.
    //
    // Retrieve the latest status before submitting
    // another generation request.

    const request = this.generationApi
      .getGenerationStatus(lessonId)
      .pipe(

        switchMap(status => {

          if (status.ready) {
            return of(status);
          }

          if (status.status === 'NOT_STARTED') {

            return this.generationApi
              .startGeneration(lessonId)
              .pipe(
                catchError(error =>
                  this.recoverStatusResponse(error)
                )
              );
          }

          if (
            status.status === 'RETRY_REQUIRED' &&
            status.canRetry
          ) {

            return this.generationApi
              .retryGeneration(lessonId)
              .pipe(
                catchError(error =>
                  this.recoverStatusResponse(error)
                )
              );
          }

          return of(status);
        })
      );

    this.beginPolling(
      lessonId,
      request
    );
  }

  // ============================================
  // HANDLE STRUCTURED BACKEND CONFLICTS
  // ============================================

  private recoverStatusResponse(
    error: unknown
  ): Observable<LessonGenerationStatusResponse> {

    if (
      error instanceof HttpErrorResponse &&
      error.status === 409
    ) {

      const response = error.error;

      if (
        response &&
        typeof response === 'object' &&
        response.lessonId === this.lessonId() &&
        typeof response.status === 'string' &&
        typeof response.ready === 'boolean' &&
        typeof response.canRetry === 'boolean' &&
        typeof response.progressPercentage === 'number'
      ) {

        return of(
          response as LessonGenerationStatusResponse
        );
      }
    }

    return throwError(() => error);
  }

  // ============================================
  // HTTP ERROR HANDLING
  // ============================================

  private handleRequestError(
    error: unknown
  ): void {

    if (!(error instanceof HttpErrorResponse)) {

      this.errorMessage.set(
        'An unexpected classroom preparation error occurred.'
      );

      this.requestErrorRetryable.set(true);

      return;
    }

    switch (error.status) {

      case 0:

        this.errorMessage.set(
          'Unable to connect to the backend. ' +
          'Check your connection and try again.'
        );

        this.requestErrorRetryable.set(true);

        break;

      case 401:

        this.errorMessage.set(
          'Your session has expired. Please sign in again.'
        );

        this.requestErrorRetryable.set(false);

        break;

      case 403:

        this.errorMessage.set(
          'You do not have permission to access this classroom.'
        );

        this.requestErrorRetryable.set(false);

        break;

      case 404:

        this.errorMessage.set(
          'The requested classroom could not be found.'
        );

        this.requestErrorRetryable.set(false);

        break;

      case 409:

        this.errorMessage.set(
          'Classroom generation state changed. ' +
          'Please check the latest status.'
        );

        this.requestErrorRetryable.set(true);

        break;

      case 429:

        this.errorMessage.set(
          'The AI service is temporarily busy. ' +
          'Please try again later.'
        );

        this.requestErrorRetryable.set(true);

        break;

      case 422:

        this.errorMessage.set(
          'The generated classroom could not pass validation.'
        );

        this.requestErrorRetryable.set(false);

        break;

      case 502:
      case 503:
      case 504:

        this.errorMessage.set(
          'Classroom preparation is temporarily unavailable. ' +
          'Previously saved teaching sections are preserved.'
        );

        this.requestErrorRetryable.set(true);

        break;

      default:

        this.errorMessage.set(
          'Unable to prepare your classroom. ' +
          'Please try again.'
        );

        this.requestErrorRetryable.set(true);
    }
  }

  // ============================================
  // STOP POLLING
  // ============================================

  private stopPolling(): void {

    this.generationSubscription?.unsubscribe();

    this.generationSubscription = null;
  }
}