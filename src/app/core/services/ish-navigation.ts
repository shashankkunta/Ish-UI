import {
  Injectable,
  inject,
  signal
} from '@angular/core';

import {
  Router
} from '@angular/router';

import {
  Auth
} from './auth';

import {
  IshLearningPlanHandoffService
} from './ish-learning-plan-handoff';

import {
  isIshActionTarget,
  resolveIshNavigationRoute
} from '../models/ish-chat.model';


// ============================================
// NAVIGATION RESULT
// ============================================

export type IshNavigationStatus =

  | 'success'

  | 'already-current'

  | 'invalid-target'

  | 'unavailable'

  | 'busy'

  | 'cancelled'

  | 'preparation-failed'

  | 'failed';


export interface IshNavigationResult {

  readonly status: IshNavigationStatus;

  readonly message?: string;

}


// ============================================
// NAVIGATION OPTIONS
// ============================================

export interface IshNavigationOptions {

  readonly isCurrent?: () => boolean;

  readonly prepareLearningPath?:
    () => Promise<boolean>;

}


// ============================================
// ISH NAVIGATION SERVICE
// ============================================

@Injectable({
  providedIn: 'root'
})
export class IshNavigationService {

  private readonly router =
    inject(Router);

  private readonly auth =
    inject(Auth);

  private readonly handoff =
    inject(IshLearningPlanHandoffService);


  // ==========================================
  // NAVIGATION STATE
  // ==========================================

  private readonly navigationInProgress =
    signal(false);

  readonly navigating =
    this.navigationInProgress.asReadonly();


  // ==========================================
  // NAVIGATE TO APPROVED FEATURE
  // ==========================================

  async navigate(

    target: unknown,

    options: IshNavigationOptions = {}

  ): Promise<IshNavigationResult> {


    // ========================================
    // VALIDATE NAVIGATION TARGET
    // ========================================

    if (!isIshActionTarget(target)) {

      return {

        status: 'invalid-target',

        message:
          'This navigation destination is not supported.'

      };

    }

    const route =
      resolveIshNavigationRoute(target);

    if (route === null) {

      return {

        status: 'invalid-target',

        message:
          'This navigation destination is not supported.'

      };

    }


    // ========================================
    // VALIDATE AUTHENTICATED SESSION
    // ========================================

    if (!this.isSessionAvailable()) {

      return {

        status: 'unavailable',

        message:
          'Your session is no longer available. ' +
          'Please sign in again.'

      };

    }


    // ========================================
    // PREVENT CONCURRENT NAVIGATION
    // ========================================

    if (this.navigationInProgress()) {

      return {

        status: 'busy',

        message:
          'Another navigation request is in progress.'

      };

    }


    // ========================================
    // CAPTURE SESSION IDENTITY
    // ========================================

    const studentId =
      this.auth.currentUser()?.id;

    const sessionGeneration =
      this.auth.getSessionGeneration();

    const isSameSession = (): boolean =>

      this.isSessionAvailable() &&

      this.auth.isCurrentSession(
        sessionGeneration
      ) &&

      this.auth.currentUser()?.id === studentId;


    const isCurrentOperation = (): boolean =>

      isSameSession() &&

      (
        options.isCurrent?.() ?? true
      );


    if (!isCurrentOperation()) {

      return {
        status: 'cancelled'
      };

    }


    // ========================================
    // LOCK NAVIGATION
    // ========================================

    this.navigationInProgress.set(true);

    let ownsHandoff = false;

    try {


      // ======================================
      // CHECK CURRENT DESTINATION
      // ======================================

      if (this.isCurrentRoute(route)) {

        return {

          status: 'already-current',

          message:
            target === 'CREATE_LEARNING_PATH'

              ? 'The learning path builder is already open. ' +
                'Your current form has been preserved.'

              : 'You are already on this page.'

        };

      }


      // ======================================
      // PREPARE LEARNING PATH HANDOFF
      // ======================================

      if (target === 'CREATE_LEARNING_PATH') {

        if (!options.prepareLearningPath) {

          return {

            status: 'preparation-failed',

            message:
              'Learning path preparation is unavailable.'

          };

        }

        ownsHandoff = true;

        const prepared =
          await options.prepareLearningPath();

        if (!isCurrentOperation()) {

          return {
            status: 'cancelled'
          };

        }

        if (!prepared) {

          return {

            status: 'preparation-failed'

          };

        }

      }


      // ======================================
      // REVALIDATE BEFORE ROUTER NAVIGATION
      // ======================================

      if (!isCurrentOperation()) {

        return {
          status: 'cancelled'
        };

      }


      // ======================================
      // EXECUTE APPROVED ROUTE
      // ======================================

      const navigated =
        await this.router.navigateByUrl(
          route
        );


      // ======================================
      // REVALIDATE AFTER ROUTER NAVIGATION
      // ======================================

      if (!isCurrentOperation()) {

        return {
          status: 'cancelled'
        };

      }


      // ======================================
      // VALIDATE NAVIGATION RESULT
      // ======================================

      if (
        !navigated ||
        !this.isCurrentRoute(route)
      ) {

        return {

          status: 'failed',

          message:
            'Unable to open that page. Please try again.'

        };

      }

      return {
        status: 'success'
      };


    } catch {

      if (!isCurrentOperation()) {

        return {
          status: 'cancelled'
        };

      }

      return {

        status: 'failed',

        message:
          'Unable to open that page. Please try again.'

      };


    } finally {


      // ======================================
      // CLEAN UP UNCONSUMED HANDOFF
      // ======================================

      if (
        ownsHandoff &&
        isSameSession()
      ) {

        this.handoff.clear();

      }


      // ======================================
      // RELEASE NAVIGATION LOCK
      // ======================================

      this.navigationInProgress.set(false);

    }

  }


  // ==========================================
  // AUTHENTICATION AVAILABILITY
  // ==========================================

  private isSessionAvailable(): boolean {

    return (

      this.auth.isLoggedIn() &&

      this.auth.currentUser() !== null &&

      !this.auth.isLoggingOut() &&

      !this.auth.isLoggingIn()

    );

  }


  // ==========================================
  // CURRENT ROUTE VALIDATION
  // ==========================================

  private isCurrentRoute(
    route: string
  ): boolean {

    return this.router.isActive(

      this.router.parseUrl(route),

      {

        paths: 'exact',

        queryParams: 'ignored',

        matrixParams: 'exact',

        fragment: 'ignored'

      }

    );

  }

}