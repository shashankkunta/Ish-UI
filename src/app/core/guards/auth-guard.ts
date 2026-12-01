import {
  inject
} from '@angular/core';

import {
  CanActivateFn,
  Router
} from '@angular/router';

import {
  catchError,
  map,
  of
} from 'rxjs';

import {
  Auth
} from '../services/auth';


// ==========================================
// AUTHENTICATION ROUTE GUARD
// ==========================================

export const authGuard: CanActivateFn = (
  route,
  state
) => {

  const auth = inject(Auth);

  const router = inject(Router);


  // ==========================================
  // VALIDATE RETURN URL
  // ==========================================

  const returnUrl =

    state.url.startsWith('/') &&

    !state.url.startsWith('//') &&

    !state.url.includes('\\')

      ? state.url

      : '/';


  // ==========================================
  // LOGIN REDIRECT
  // ==========================================

  const redirectToLogin = () => {

    return router.createUrlTree(

      ['/login'],

      {

        queryParams: {

          returnUrl

        }

      }

    );

  };


  // ==========================================
  // TEMPORARY LEGACY AUTHENTICATION
  // ==========================================

  if (!auth.cookieAuthenticationEnabled) {

    if (

      auth.getAccessToken() &&

      auth.isLoggedIn()

    ) {

      return true;

    }

    return redirectToLogin();

  }


  // ==========================================
  // PREVENT NAVIGATION DURING LOGOUT
  // ==========================================

  if (auth.isLoggingOut()) {

    return false;

  }


  // ==========================================
  // EXISTING VALID SESSION
  // ==========================================

  if (

    auth.isLoggedIn() &&

    auth.tokenExpiresAt() > Date.now() &&

    auth.idleExpiresAt() > Date.now() &&

    auth.sessionExpiresAt() > Date.now()

  ) {

    return true;

  }


  // ==========================================
  // RESTORE OR VALIDATE SESSION
  // ==========================================

  return auth.initializeSession().pipe(

    map(authenticated => {


      // --------------------------------------
      // LOGOUT STARTED DURING INITIALIZATION
      // --------------------------------------

      if (auth.isLoggingOut()) {

        return false;

      }


      // --------------------------------------
      // AUTHENTICATED SESSION
      // --------------------------------------

      if (

        authenticated &&

        auth.isLoggedIn()

      ) {

        return true;

      }


      // --------------------------------------
      // TEMPORARY SERVICE UNAVAILABILITY
      // --------------------------------------

      if (

        auth.authStatus() === 'unavailable'

      ) {

        return false;

      }


      // --------------------------------------
      // UNAUTHENTICATED SESSION
      // --------------------------------------

      return redirectToLogin();

    }),


    // ========================================
    // UNEXPECTED INITIALIZATION FAILURE
    // ========================================

    catchError(() => {

      // Do not treat every unexpected error
      // as an expired authentication session.

      return of(false);

    })

  );

};