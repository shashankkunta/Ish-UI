import {
  TestBed
} from '@angular/core/testing';

import {
  provideHttpClient
} from '@angular/common/http';

import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';

import {
  AuthSessionApi,
  SKIP_AUTH_RECOVERY
} from './auth-session-api';

import {
  AuthenticatedSessionResponse
} from '../models/auth.models';

import {
  describe,
  beforeEach,
  afterEach,
  it,
  expect
} from 'vitest';


describe('AuthSessionApi', () => {

  let service: AuthSessionApi;

  let httpMock: HttpTestingController;


  const sessionResponse:
    AuthenticatedSessionResponse = {

    authenticated: true,

    user: {
      id: 1,
      fullName: 'Test Student',
      email: 'student@example.com',
      role: 'STUDENT'
    },

    session: {
      accessTokenExpiresAt:
        '2026-11-27T15:15:00Z',

      idleExpiresAt:
        '2026-11-27T15:30:00Z',

      expiresAt:
        '2026-11-28T15:00:00Z'
    }

  };


  beforeEach(() => {

    TestBed.configureTestingModule({

      providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ]

    });

    service = TestBed.inject(AuthSessionApi);

    httpMock = TestBed.inject(
      HttpTestingController
    );

  });


  afterEach(() => {

    httpMock.verify();

  });


  function completeCsrfRequest(): void {

    const request = httpMock.expectOne(
      '/api/auth/csrf'
    );

    expect(request.request.method)
      .toBe('GET');

    expect(
      request.request.context.get(
        SKIP_AUTH_RECOVERY
      )
    ).toBe(true);

    request.flush(null, {
      status: 204,
      statusText: 'No Content'
    });

  }


  // ==========================================
  // SERVICE CREATION
  // ==========================================

  it('should create the service', () => {

    expect(service).toBeTruthy();

  });


  // ==========================================
  // CSRF INITIALIZATION
  // ==========================================

  it('should initialize CSRF', () => {

    service.initializeCsrf().subscribe();

    completeCsrfRequest();

  });


  // ==========================================
  // EMAIL LOGIN
  // ==========================================

  it('should initialize CSRF before login', () => {

    service.login(
      ' Student@Example.com ',
      'test-password'
    ).subscribe(response => {

      expect(response).toEqual(sessionResponse);

    });

    completeCsrfRequest();

    const request = httpMock.expectOne(
      '/api/auth/login'
    );

    expect(request.request.method)
      .toBe('POST');

    expect(request.request.body).toEqual({
      email: 'student@example.com',
      password: 'test-password'
    });

    expect(request.request.withCredentials)
      .toBe(true);

    expect(
      request.request.context.get(
        SKIP_AUTH_RECOVERY
      )
    ).toBe(true);

    expect(
      request.request.headers.has('Authorization')
    ).toBe(false);

    request.flush(sessionResponse);

  });


  // ==========================================
  // GOOGLE LOGIN
  // ==========================================

  it('should support Google login', () => {

    service.loginWithGoogle(
      'google-credential'
    ).subscribe(response => {

      expect(response).toEqual(sessionResponse);

    });

    completeCsrfRequest();

    const request = httpMock.expectOne(
      '/api/auth/google'
    );

    expect(request.request.method)
      .toBe('POST');

    expect(request.request.body).toEqual({
      credential: 'google-credential'
    });

    request.flush(sessionResponse);

  });


  // ==========================================
  // RESTORE SESSION
  // ==========================================

  it('should restore the current session', () => {

    service.getCurrentSession()
      .subscribe(response => {

        expect(response).toEqual(sessionResponse);

      });

    const request = httpMock.expectOne(
      '/api/auth/session'
    );

    expect(request.request.method)
      .toBe('GET');

    expect(
      request.request.context.get(
        SKIP_AUTH_RECOVERY
      )
    ).toBe(true);

    request.flush(sessionResponse);

  });


  // ==========================================
  // REFRESH SESSION
  // ==========================================

  it('should refresh the authentication session', () => {

    service.refreshSession()
      .subscribe(response => {

        expect(response).toEqual(sessionResponse);

      });

    completeCsrfRequest();

    const request = httpMock.expectOne(
      '/api/auth/refresh'
    );

    expect(request.request.method)
      .toBe('POST');

    expect(request.request.body)
      .toEqual({});

    expect(
      request.request.context.get(
        SKIP_AUTH_RECOVERY
      )
    ).toBe(true);

    request.flush(sessionResponse);

  });


  // ==========================================
  // CONCURRENT REFRESH
  // ==========================================

  it('should propagate concurrent refresh conflicts', () => {

    service.refreshSession().subscribe({

      next: () => {

        throw new Error(
          'Expected concurrent refresh error'
        );

      },

      error: error => {

        expect(error.status).toBe(409);

        expect(error.error.code)
          .toBe('CONCURRENT_REFRESH');

      }

    });

    completeCsrfRequest();

    const request = httpMock.expectOne(
      '/api/auth/refresh'
    );

    request.flush(
      {
        code: 'CONCURRENT_REFRESH',
        message: 'Session refresh is already in progress'
      },
      {
        status: 409,
        statusText: 'Conflict'
      }
    );

  });


  // ==========================================
  // INVALID SESSION
  // ==========================================

  it('should propagate invalid session errors', () => {

    service.refreshSession().subscribe({

      next: () => {

        throw new Error(
          'Expected invalid session error'
        );

      },

      error: error => {

        expect(error.status).toBe(401);

        expect(error.error.code)
          .toBe('SESSION_INVALID');

      }

    });

    completeCsrfRequest();

    const request = httpMock.expectOne(
      '/api/auth/refresh'
    );

    request.flush(
      {
        code: 'SESSION_INVALID',
        message: 'Authentication session is invalid or expired'
      },
      {
        status: 401,
        statusText: 'Unauthorized'
      }
    );

  });


  // ==========================================
  // LOGOUT
  // ==========================================

  it('should perform server-side logout', () => {

    service.logout().subscribe();

    completeCsrfRequest();

    const request = httpMock.expectOne(
      '/api/auth/logout'
    );

    expect(request.request.method)
      .toBe('POST');

    expect(
      request.request.context.get(
        SKIP_AUTH_RECOVERY
      )
    ).toBe(true);

    request.flush(null, {
      status: 204,
      statusText: 'No Content'
    });

  });


  // ==========================================
  // ACTIVITY
  // ==========================================

  it('should record meaningful user activity', () => {

    const activityResponse = {
      idleExpiresAt: '2026-11-27T16:00:00Z'
    };

    service.recordActivity()
      .subscribe(response => {

        expect(response).toEqual(activityResponse);

      });

    const request = httpMock.expectOne(
      '/api/auth/activity'
    );

    expect(request.request.method)
      .toBe('POST');

    expect(
      request.request.context.get(
        SKIP_AUTH_RECOVERY
      )
    ).toBe(false);

    request.flush(activityResponse);

  });


  // ==========================================
  // CSRF FAILURE
  // ==========================================

  it('should not submit login when CSRF initialization fails', () => {

    service.login(
      'student@example.com',
      'test-password'
    ).subscribe({

      next: () => {

        throw new Error(
          'Expected CSRF initialization failure'
        );

      },

      error: error => {

        expect(error.status).toBe(503);

      }

    });

    const request = httpMock.expectOne(
      '/api/auth/csrf'
    );

    request.flush(null, {
      status: 503,
      statusText: 'Service Unavailable'
    });

    httpMock.expectNone('/api/auth/login');

  });

});