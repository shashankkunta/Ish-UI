import {
  inject
} from '@angular/core';

import {
  HttpErrorResponse,
  HttpInterceptorFn
} from '@angular/common/http';

import {
  catchError,
  switchMap,
  throwError
} from 'rxjs';

import {
  Auth
} from '../services/auth';

import {
  SKIP_AUTH_RECOVERY
} from '../services/auth-session-api';

import {
  environment
} from '../../../environments/environment';


// ==========================================
// PUBLIC AUTHENTICATION ENDPOINTS
// ==========================================

const PUBLIC_AUTH_PATHS = new Set([

  '/auth/login',

  '/auth/register',
  '/auth/register/code',

  '/auth/google',

  '/auth/forgot-password',

  '/auth/verify-reset-code',

  '/auth/reset-password'

]);


// ==========================================
// SESSION MANAGEMENT ENDPOINTS
// ==========================================

const SESSION_MANAGEMENT_PATHS = new Set([

  '/auth/csrf',

  '/auth/session',

  '/auth/refresh',

  '/auth/logout'

]);


// ==========================================
// AUTHENTICATION INTERCEPTOR
// ==========================================

export const authInterceptor: HttpInterceptorFn = (
  request,
  next
) => {

  const apiUrl =
    environment.apiUrl.replace(/\/+$/, '');

  const requestPath =
    request.url.split(/[?#]/)[0];


  // ==========================================
  // ONLY HANDLE OUR BACKEND API
  // ==========================================

  const isBackendRequest =

    requestPath === apiUrl ||

    requestPath.startsWith(`${apiUrl}/`);

  if (!isBackendRequest) {

    return next(request);

  }


  // ==========================================
  // RESOLVE RELATIVE API PATH
  // ==========================================

  const relativePath =
    requestPath.substring(apiUrl.length);


  // ==========================================
  // SKIP AUTHENTICATION RECOVERY
  // ==========================================

  if (
    request.context.get(SKIP_AUTH_RECOVERY)
  ) {

    return next(request);

  }


  // ==========================================
  // PUBLIC AUTHENTICATION REQUESTS
  // ==========================================

  const isPublicAuthRequest =

    request.method.toUpperCase() === 'POST' &&

    PUBLIC_AUTH_PATHS.has(relativePath);

  if (isPublicAuthRequest) {

    return next(request);

  }


  // ==========================================
  // SESSION MANAGEMENT REQUESTS
  // ==========================================

  if (
    SESSION_MANAGEMENT_PATHS.has(relativePath)
  ) {

    return next(request);

  }


  // ==========================================
  // RESOLVE AUTHENTICATION SERVICE
  // ==========================================

  const auth = inject(Auth);


  // ==========================================
  // TEMPORARY LEGACY AUTHENTICATION
  // ==========================================

  if (!auth.cookieAuthenticationEnabled) {

    const hadSession =
      auth.hasStoredSession();

    const token =
      auth.getAccessToken();

    if (hadSession && !token) {

      auth.handleSessionExpired();

      return throwError(() =>

        new HttpErrorResponse({

          status: 401,

          statusText: 'Session expired',

          url: request.url,

          error: {

            message: 'Your session has expired.'

          }

        })

      );

    }

    const authenticatedRequest = token

      ? request.clone({

          setHeaders: {

            Authorization: `Bearer ${token}`

          }

        })

      : request;

    return next(authenticatedRequest).pipe(

      catchError((error: unknown) => {

        if (

          error instanceof HttpErrorResponse &&

          error.status === 401 &&

          token !== null &&

          auth.isCurrentAccessToken(token)

        ) {

          auth.handleSessionExpired(token);

        }

        return throwError(() => error);

      })

    );

  }


  // ==========================================
  // COOKIE AUTHENTICATION
  // ==========================================

  const authenticatedRequest =
    request.clone({

      withCredentials: true,

      headers:
        request.headers.delete('Authorization')

    });


  // ==========================================
  // CAPTURE SESSION IDENTITY
  // ==========================================

  const generation =
    auth.getSessionGeneration();

  const revision =
    auth.getSessionRevision();

  const hadSession =
    auth.hasStoredSession();


  // ==========================================
  // SEND ORIGINAL REQUEST
  // ==========================================

  return next(authenticatedRequest).pipe(

    catchError((error: unknown) => {


      // ======================================
      // ONLY RECOVER HTTP 401 ERRORS
      // ======================================

      if (

        !(error instanceof HttpErrorResponse) ||

        error.status !== 401

      ) {

        return throwError(() => error);

      }


      // ======================================
      // IGNORE OLD SESSION RESPONSES
      // ======================================

      if (
        !auth.isCurrentSession(generation)
      ) {

        return throwError(() => error);

      }


      // ======================================
      // DO NOT REFRESH DURING LOGOUT
      // ======================================

      if (auth.isLoggingOut()) {

        return throwError(() => error);

      }


      // ======================================
      // DO NOT REFRESH ANONYMOUS REQUESTS
      // ======================================

      if (!hadSession) {

        return throwError(() => error);

      }


      // ======================================
      // CHECK WHETHER ANOTHER REQUEST
      // ALREADY UPDATED THE SESSION
      // ======================================

      if (

        auth.getSessionRevision() !== revision &&

        auth.isLoggedIn() &&

        auth.tokenExpiresAt() > Date.now()

      ) {

        return next(authenticatedRequest);

      }


      // ======================================
      // ATTEMPT SINGLE-FLIGHT REFRESH
      // ======================================

      return auth.refreshSession().pipe(


        // ====================================
        // HANDLE REFRESH FAILURE
        // ====================================

        catchError((refreshError: unknown) => {

          if (

            auth.isCurrentSession(generation) &&

            !auth.isLoggingOut() &&

            auth.isInvalidSessionError(
              refreshError
            )

          ) {

            auth.expireSession(
              'session-expired'
            );

          }

          return throwError(
            () => refreshError
          );

        }),


        // ====================================
        // RETRY ORIGINAL REQUEST ONCE
        // ====================================

        switchMap(response => {

          if (

            !auth.isCurrentSession(generation) ||

            auth.isLoggingOut()

          ) {

            return throwError(() => error);

          }

          if (!response.authenticated) {

            auth.expireSession(
              'session-expired'
            );

            return throwError(() => error);

          }

          return next(authenticatedRequest);

        })

      );

    })

  );

};
