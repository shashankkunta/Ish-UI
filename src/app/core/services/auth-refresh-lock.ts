import {
  Injectable,
  PLATFORM_ID,
  inject,
  computed,
  signal
} from '@angular/core';

import {
  isPlatformBrowser
} from '@angular/common';

import {
  AUTH_REFRESH_LOCK_NAME,
  AuthRefreshLockStrategy
} from '../models/auth-coordination.models';


// ==========================================
// REFRESH LOCK EXECUTION OPTIONS
// ==========================================

export interface AuthRefreshLockOptions {

  signal?: AbortSignal;

  acquisitionTimeoutMs?: number;

}


// ==========================================
// REFRESH LOCK EXECUTION CONTEXT
// ==========================================

export interface AuthRefreshLockContext {

  strategy: AuthRefreshLockStrategy;

  signal?: AbortSignal;

}


// ==========================================
// REFRESH LOCK TIMEOUT ERROR
// ==========================================

export class AuthRefreshLockTimeoutError
  extends Error {

  constructor() {

    super(
      'Timed out waiting for the authentication refresh lock.'
    );

    this.name =
      'AuthRefreshLockTimeoutError';

  }

}


// ==========================================
// REFRESH LOCK SERVICE
// ==========================================

@Injectable({
  providedIn: 'root'
})
export class AuthRefreshLock {

  private readonly platformId =
    inject(PLATFORM_ID);

  private readonly isBrowser =
    isPlatformBrowser(this.platformId);


  // ========================================
  // CONFIGURATION
  // ========================================

  private readonly defaultAcquisitionTimeoutMs =
    15_000;

  private readonly maximumAcquisitionTimeoutMs =
    60_000;


  // ========================================
  // WEB LOCKS AVAILABILITY
  // ========================================

  private readonly lockManager =
    this.resolveLockManager();

  readonly supported =
    this.lockManager !== null;

  readonly strategy: AuthRefreshLockStrategy =
    this.supported
      ? 'web-locks'
      : 'uncoordinated';


  // ========================================
  // LOCAL LOCK STATE
  // ========================================

  private readonly waitingCountState =
    signal(0);

  private readonly activeCountState =
    signal(0);

  readonly waitingCount =
    this.waitingCountState.asReadonly();

  readonly activeCount =
    this.activeCountState.asReadonly();

  readonly isWaiting = computed(() =>

    this.waitingCount() > 0

  );

  readonly isExecuting = computed(() =>

    this.activeCount() > 0

  );

  readonly isBusy = computed(() =>

    this.isWaiting() ||
    this.isExecuting()

  );


  // ========================================
  // EXECUTE WITH REFRESH LOCK
  // ========================================

  async runExclusive<T>(

    operation: (
      context: AuthRefreshLockContext
    ) => Promise<T>,

    options: AuthRefreshLockOptions = {}

  ): Promise<T> {

    this.throwIfAborted(
      options.signal
    );

    const timeoutMs =
      this.resolveAcquisitionTimeout(
        options.acquisitionTimeoutMs
      );


    // ======================================
    // FALLBACK WITHOUT WEB LOCKS
    // ======================================

    if (!this.lockManager) {

      return this.executeOperation(

        operation,

        {
          strategy: 'uncoordinated',
          signal: options.signal
        }

      );

    }


    // ======================================
    // COORDINATED EXECUTION
    // ======================================

    return this.executeWithWebLock(

      this.lockManager,

      operation,

      timeoutMs,

      options.signal

    );

  }


  // ========================================
  // EXECUTE USING WEB LOCKS
  // ========================================

  private async executeWithWebLock<T>(

    lockManager: LockManager,

    operation: (
      context: AuthRefreshLockContext
    ) => Promise<T>,

    timeoutMs: number,

    externalSignal?: AbortSignal

  ): Promise<T> {

    const acquisitionController =
      new AbortController();

    let acquired = false;

    let timedOut = false;

    let countedAsWaiting = true;

    let timeoutId:
      ReturnType<typeof setTimeout> | undefined;


    // ======================================
    // FORWARD EXTERNAL CANCELLATION
    // ======================================

    const onExternalAbort = (): void => {

      if (!acquired) {

        acquisitionController.abort(
          externalSignal?.reason
        );

      }

    };

    const stopAcquisitionTimer = (): void => {

      if (timeoutId !== undefined) {

        clearTimeout(timeoutId);

        timeoutId = undefined;

      }

    };

    const stopWaiting = (): void => {

      if (!countedAsWaiting) {
        return;
      }

      countedAsWaiting = false;

      this.waitingCountState.update(

        count => Math.max(0, count - 1)

      );

    };


    // ======================================
    // REGISTER WAITING OPERATION
    // ======================================

    this.waitingCountState.update(

      count => count + 1

    );

    try {

      externalSignal?.addEventListener(

        'abort',

        onExternalAbort,

        { once: true }

      );

      if (externalSignal?.aborted) {

        onExternalAbort();

      }


      // ====================================
      // BOUNDED LOCK ACQUISITION
      // ====================================

      timeoutId = setTimeout(() => {

        if (acquired) {
          return;
        }

        timedOut = true;

        acquisitionController.abort(
          new AuthRefreshLockTimeoutError()
        );

      }, timeoutMs);


      // ====================================
      // REQUEST EXCLUSIVE BROWSER LOCK
      // ====================================

      return await lockManager.request(

        AUTH_REFRESH_LOCK_NAME,

        {

          mode: 'exclusive',

          signal:
            acquisitionController.signal

        },

        async lock => {

          if (!lock) {

            throw new Error(
              'Authentication refresh lock was not acquired.'
            );

          }

          acquired = true;

          stopAcquisitionTimer();

          stopWaiting();

          externalSignal?.removeEventListener(

            'abort',

            onExternalAbort

          );

          this.throwIfAborted(
            externalSignal
          );


          // ================================
          // EXECUTE WHILE HOLDING LOCK
          // ================================

          return await this.executeOperation(

            operation,

            {

              strategy: 'web-locks',

              signal: externalSignal

            }

          );

        }

      );

    } catch (error: unknown) {

      if (!acquired && timedOut) {

        throw new AuthRefreshLockTimeoutError();

      }

      throw error;

    } finally {

      stopAcquisitionTimer();

      stopWaiting();

      externalSignal?.removeEventListener(

        'abort',

        onExternalAbort

      );

    }

  }


  // ========================================
  // EXECUTE PROTECTED OPERATION
  // ========================================

  private async executeOperation<T>(

    operation: (
      context: AuthRefreshLockContext
    ) => Promise<T>,

    context: AuthRefreshLockContext

  ): Promise<T> {

    this.throwIfAborted(
      context.signal
    );

    this.activeCountState.update(

      count => count + 1

    );

    try {

      return await operation(context);

    } finally {

      this.activeCountState.update(

        count => Math.max(0, count - 1)

      );

    }

  }


  // ========================================
  // RESOLVE BROWSER LOCK MANAGER
  // ========================================

  private resolveLockManager():
    LockManager | null {

    if (
      !this.isBrowser ||
      typeof navigator === 'undefined'
    ) {
      return null;
    }

    try {

      const manager =
        navigator.locks;

      if (
        !manager ||
        typeof manager.request !== 'function'
      ) {
        return null;
      }

      return manager;

    } catch {

      return null;

    }

  }


  // ========================================
  // VALIDATE ACQUISITION TIMEOUT
  // ========================================

  private resolveAcquisitionTimeout(

    requestedTimeout?: number

  ): number {

    if (requestedTimeout === undefined) {

      return this.defaultAcquisitionTimeoutMs;

    }

    if (
      !Number.isFinite(requestedTimeout) ||
      requestedTimeout <= 0
    ) {

      throw new RangeError(
        'Refresh lock acquisition timeout must be a positive finite number.'
      );

    }

    return Math.min(

      this.maximumAcquisitionTimeoutMs,

      Math.max(
        1,
        Math.floor(requestedTimeout)
      )

    );

  }


  // ========================================
  // CHECK CANCELLATION
  // ========================================

  private throwIfAborted(

    signal?: AbortSignal

  ): void {

    if (!signal?.aborted) {
      return;
    }

    throw signal.reason ??

      new DOMException(

        'Authentication refresh operation was cancelled.',

        'AbortError'

      );

  }

}