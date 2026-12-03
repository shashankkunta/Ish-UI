import {
  Injectable,
  DestroyRef,
  computed,
  inject,
  signal
} from '@angular/core';
import {
  NavigationHistoryService
} from './navigation-history';
import {
  HttpClient,
  HttpErrorResponse
} from '@angular/common/http';

import {
  Router
} from '@angular/router';

import {
  Observable,
  catchError,
  defer,
  finalize,
  map,
  of,
  shareReplay,
  switchMap,
  tap,
  throwError,
  timer,
  timeout,
  lastValueFrom,
  from,
  Subscription
} from 'rxjs';

import {
  AuthUser,
  AuthSessionResponse,
  AuthSessionMetadataResponse,
  AuthStatus,
  AuthActivityResponse,
  RegisterResponse,
  UserProfile,
  AuthMessageResponse,
  VerifyResetCodeResponse,
  SessionExpirationReason
} from '../models/auth.models';

import {
  AuthSessionApi
} from './auth-session-api';

import {
  LegacyAuth,
  LoginResponse
} from './legacy-auth';

import {
  environment
} from '../../../environments/environment';


// ==========================================
// BACKWARD COMPATIBLE TYPE EXPORTS
// ==========================================

export type {
  AuthUser,
  RegisterResponse,
  UserProfile,
  AuthMessageResponse,
  VerifyResetCodeResponse,
  AuthSessionResponse,
  AuthSessionMetadataResponse
} from '../models/auth.models';

export type {
  LoginResponse
} from './legacy-auth';


import { AuthInactivityCoordinator } from './auth-inactivity-coordinator';
import type { AuthActivityReportResult, AuthInactivityExpirationReason } from '../models/auth-inactivity.models';
import type { AuthDeadlineValidationResult } from './auth-inactivity-monitor';
import { AuthBrowserLifecycle } from './auth-browser-lifecycle';
import { AuthCrossTab } from './auth-cross-tab';
import type { AuthCrossTabEventPayload } from '../models/auth-coordination.models';
import { AuthRefreshLock } from './auth-refresh-lock';
import { AuthRefreshScheduler } from './auth-refresh-scheduler';
import { AuthCoordinatedRefreshResult } from '../models/auth-coordination.models';

@Injectable({
  providedIn: 'root'
})
export class Auth {

  private readonly http = inject(HttpClient);

  private readonly router = inject(Router);
  private readonly navigationHistory =
  inject(NavigationHistoryService);

  private readonly sessionApi =
    inject(AuthSessionApi);

  readonly cookieAuthenticationEnabled =
    environment.cookieAuthenticationEnabled;

  private readonly legacyAuth =
    this.cookieAuthenticationEnabled
      ? null
      : inject(LegacyAuth);

  private readonly inactivity = this.cookieAuthenticationEnabled ? inject(AuthInactivityCoordinator) : null;
  private readonly refreshLock = inject(AuthRefreshLock);
  private readonly refreshScheduler = inject(AuthRefreshScheduler);
  private schedulerStarted = false;
  private readonly crossTab = inject(AuthCrossTab);
  private readonly destroyRef = inject(DestroyRef);
  private crossTabSubscription: Subscription | null = null;
  private crossTabTimer: ReturnType<typeof setTimeout> | null = null;
  private crossTabPending = false;
  private crossTabRunning = false;
  private crossTabDestroyed = false;

  private readonly browserLifecycle = inject(AuthBrowserLifecycle);
  private browserSubscription: Subscription | null = null;
  private browserRecoveryPending = false;

  initializeBrowserLifecycle(): void {
    if (!this.cookieAuthenticationEnabled || this.browserSubscription || this.crossTabDestroyed) return;
    this.browserLifecycle.initialize();
    this.browserSubscription = this.browserLifecycle.events$.subscribe(() => {
      if (!this.browserLifecycle.visible() || !this.browserLifecycle.online()) {
        this.refreshScheduler.pause();
        this.inactivity?.pauseBrowserActivity();
        return;
      }
      this.refreshScheduler.pause();
      this.inactivity?.pauseBrowserActivity();
      this.browserRecoveryPending = true;
      this.crossTabPending = true;
      this.queueCrossTabRevalidation();
    });
  }

  // Called during application startup in 10.2A.9.7.
  initializeCrossTab(): void {
    if (!this.cookieAuthenticationEnabled || this.crossTabSubscription || this.crossTabDestroyed) return;
    this.crossTabSubscription = this.crossTab.events$.subscribe(() => {
      this.crossTabPending = true;
      this.queueCrossTabRevalidation();
    });
    this.crossTab.initialize();
  }

  private publishCrossTab(payload: AuthCrossTabEventPayload): void {
    if (this.cookieAuthenticationEnabled && !this.crossTabDestroyed) {
      this.crossTab.publish(payload);
    }
  }

  private queueCrossTabRevalidation(delay = 150): void {
    if (this.crossTabDestroyed || this.crossTabTimer !== null || this.crossTabRunning) return;
    this.crossTabTimer = setTimeout(() => {
      this.crossTabTimer = null;
      if (this.crossTabDestroyed || !this.crossTabPending) return;
      if (this.hasAuthenticationOperation()) {
        this.queueCrossTabRevalidation(500);
        return;
      }
      const recover = this.browserRecoveryPending && this.browserLifecycle.visible() && this.browserLifecycle.online();
      this.browserRecoveryPending = false;
      this.crossTabPending = false;
      this.crossTabRunning = true;
      void this.revalidateCrossTabSession(recover).finally(() => {
        this.crossTabRunning = false;
        if (this.crossTabPending) this.queueCrossTabRevalidation();
      }).catch(() => {});
    }, delay);
  }

  private async revalidateCrossTabSession(recover = false): Promise<void> {
    const generation = this.sessionGeneration;
    const revision = this.sessionRevision;
    const isCurrent = () => !this.crossTabDestroyed &&
      generation === this.sessionGeneration && revision === this.sessionRevision &&
      !this.hasAuthenticationOperation();
    try {
      const response = await this.refreshLock.runExclusive(async () => {
        if (!isCurrent()) return null;
        return lastValueFrom(this.sessionApi.getCurrentSession().pipe(
          timeout(this.authenticationTimeoutMs)
        ));
      });
      if (!isCurrent() || response === null) {
        if (!this.crossTabDestroyed) { this.crossTabPending = true; this.browserRecoveryPending ||= recover; }
        return;
      }
      if (!response.authenticated) {
        this.expireSession('session-expired', false);
        return;
      }
      const previousUser = this.userState();
      if (previousUser && previousUser.id !== response.user.id) {
        // Do not mix cached learning data from different accounts.
        this.clearSessionState();
        if (typeof window !== 'undefined') window.location.reload();
        return;
      }
      this.applySession(response);
      if (recover && this.browserLifecycle.visible() && this.browserLifecycle.online()) {
        this.refreshScheduler.resume();
        this.inactivity?.resumeBrowserActivity();
      }
    } catch (error: unknown) {
      if (!isCurrent()) {
        if (!this.crossTabDestroyed) { this.crossTabPending = true; this.browserRecoveryPending ||= recover; }
        return;
      }
      if (recover && error instanceof HttpErrorResponse && error.status === 401 &&
          !this.isInvalidSessionError(error) && this.browserLifecycle.visible() && this.browserLifecycle.online()) {
        // The validation lock has been released. Use the existing single-flight refresh path.
        try {
          const response = await lastValueFrom(this.refreshSession());
          if (response.authenticated && this.isCurrentSession(generation) && !this.logoutState()) {
            if (this.browserLifecycle.visible() && this.browserLifecycle.online()) {
              this.refreshScheduler.resume();
              this.inactivity?.resumeBrowserActivity();
            }
          } else if (!response.authenticated && this.sessionGeneration === generation + 1 && !this.logoutState()) {
            this.expireSession('session-expired', false);
          }
        } catch (refreshError: unknown) {
          if (!this.isCurrentSession(generation) || this.logoutState() || this.crossTabDestroyed) return;
          if (this.isInvalidSessionError(refreshError)) this.expireSession('session-expired', false);
          else {
            this.statusState.set('unavailable');
            this.inactivity?.pauseBrowserActivity();
            this.stopRefreshScheduler();
          }
        }
        return;
      }
      if (this.isInvalidSessionError(error)) {
        this.expireSession('session-expired', false);
      } else {
        // A generic 401 may only mean an expired access cookie.
        // Never rotate credentials solely because of a notification.
        this.statusState.set('unavailable');
        this.inactivity?.pauseBrowserActivity();
        this.stopRefreshScheduler();
      }
    }
  }

  private readonly authenticationTimeoutMs = 15_000;

  private readonly apiUrl =
    `${environment.apiUrl}/auth`;


  // ==========================================
  // AUTHENTICATION STATE
  // ==========================================

  private readonly userState =
    signal<AuthUser | null>(null);

  private readonly sessionState =
    signal<AuthSessionMetadataResponse | null>(
      null
    );

  private readonly statusState =
    signal<AuthStatus>('initializing');

  private readonly refreshState =
    signal(false);

  private readonly logoutState =
    signal(false);


  // ==========================================
  // SESSION COORDINATION
  // ==========================================

  private sessionGeneration = 0;

  private sessionRevision = 0;

  private initializationRequest$:
    Observable<boolean> | null = null;

  private refreshRequest$:
    Observable<AuthSessionResponse> | null = null;

  private logoutRequest$:
    Observable<void> | null = null;


  // ==========================================
  // PUBLIC SIGNALS
  // ==========================================

  readonly currentUser = computed(() => {

    if (this.legacyAuth) {
      return this.legacyAuth.currentUser();
    }

    return this.userState();

  });


  readonly authStatus = computed<AuthStatus>(() => {

    if (this.legacyAuth) {

      return this.legacyAuth.isLoggedIn()
        ? 'authenticated'
        : 'unauthenticated';

    }

    return this.statusState();

  });


  readonly sessionMetadata =
    this.sessionState.asReadonly();


  readonly isRefreshing =
    this.refreshState.asReadonly();


  readonly isLoggingOut =
    this.logoutState.asReadonly();


  readonly isLoggedIn = computed(() => {

    if (this.legacyAuth) {
      return this.legacyAuth.isLoggedIn();
    }

    return (
      this.statusState() === 'authenticated' &&
      this.userState() !== null &&
      this.sessionState() !== null
    );

  });


  readonly tokenExpiresAt = computed(() => {

    if (this.legacyAuth) {
      return this.legacyAuth.tokenExpiresAt();
    }

    const session = this.sessionState();

    return session
      ? Date.parse(session.accessTokenExpiresAt)
      : 0;

  });


  readonly idleExpiresAt = computed(() => {

    const session = this.sessionState();

    return session
      ? Date.parse(session.idleExpiresAt)
      : 0;

  });


  readonly sessionExpiresAt = computed(() => {

    const session = this.sessionState();

    return session
      ? Date.parse(session.expiresAt)
      : 0;

  });


  // ==========================================
  // CONSTRUCTOR
  // ==========================================

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.crossTabDestroyed = true;
      this.inactivity?.stop();
      this.crossTabSubscription?.unsubscribe();
      this.browserSubscription?.unsubscribe();
      if (this.crossTabTimer !== null) clearTimeout(this.crossTabTimer);
      this.crossTabTimer = null;
      this.stopRefreshScheduler();
    });

    if (this.cookieAuthenticationEnabled) {

      this.clearLegacyStorage();

    }

  }


  initializeSession(): Observable<boolean> {

  if (this.legacyAuth) {

    return of(
      this.legacyAuth.isLoggedIn()
    );

  }

  if (

    this.logoutState() ||

    this.loginState()

  ) {

    return of(false);

  }

  if (this.initializationRequest$) {

    return this.initializationRequest$;

  }

  if (

    this.isLoggedIn() &&

    this.tokenExpiresAt() > Date.now() &&

    this.idleExpiresAt() > Date.now() &&

    this.sessionExpiresAt() > Date.now()

  ) {

    return of(true);

  }

  const generation =
    this.sessionGeneration;


  const request$ = defer(() => {

    this.statusState.set('initializing');

    return this.sessionApi
      .getCurrentSession().pipe(timeout(this.authenticationTimeoutMs));

  }).pipe(


    catchError((error: unknown) => {

      if (

        generation === this.sessionGeneration &&

        !this.logoutState() &&

        error instanceof HttpErrorResponse &&

        error.status === 401

      ) {

        return this.refreshSession();

      }

      return throwError(() => error);

    }),

    map(response => {

      if (

        generation !== this.sessionGeneration ||

        this.logoutState()

      ) {

        return false;

      }

      this.applySession(response);

      return response.authenticated;

    }),


    // ========================================
    // HANDLE SESSION RESTORATION FAILURE
    // ========================================

    catchError((error: unknown) => {

      if (

        generation !== this.sessionGeneration ||

        this.logoutState()

      ) {

        return of(false);

      }


      if (this.isInvalidSessionError(error)) {

        this.clearSessionState();

        return of(false);

      }


      // Preserve the existing session context
      // when the backend is temporarily unavailable.

      this.statusState.set('unavailable');

      return of(false);

    }),


    // ========================================
    // CLEAN UP INITIALIZATION
    // ========================================

    finalize(() => {

      this.initializationRequest$ = null;

    }),


    // ========================================
    // SHARE INITIALIZATION REQUEST
    // ========================================

    shareReplay({

      bufferSize: 1,

      refCount: false

    })

  );


  this.initializationRequest$ = request$;

  return request$;

}


  // ==========================================
  // RESTORE CURRENT SESSION
  // ==========================================

  restoreSession():
    Observable<AuthSessionResponse> {

    const generation =
      this.sessionGeneration;

    const revision =
      this.sessionRevision;

    return this.sessionApi
      .getCurrentSession()
      .pipe(

        tap(response => {

          if (
            generation === this.sessionGeneration &&
            revision === this.sessionRevision && !this.logoutState() && !this.loginState()
          ) {

            this.applySession(response);

          }

        })

      );

  }


  login(
  email: string,
  password: string
): Observable<LoginResponse | AuthSessionResponse> {

  if (this.legacyAuth) {

    return this.legacyAuth.login(
      email,
      password
    );

  }

  return defer(() => {

    if (this.hasAuthenticationOperation()) {

      return throwError(() =>
        new Error(
          'Another authentication operation is in progress.'
        )
      );

    }

    this.loginState.set(true);

    const generation =
      ++this.sessionGeneration;

    return this.sessionApi
      .login(email, password)
      .pipe(

        tap(response => {

          if (
            generation === this.sessionGeneration
          ) {

            this.applySession(response);
            if (response.authenticated) this.publishCrossTab({ type: 'SESSION_ESTABLISHED' });

          }

        }),

        finalize(() => {

          this.loginState.set(false);
          this.syncRefreshScheduler();

        })

      );

  });

}


  loginWithGoogle(
  credential: string
): Observable<LoginResponse | AuthSessionResponse> {

  if (this.legacyAuth) {

    return this.legacyAuth
      .loginWithGoogle(credential);

  }

  return defer(() => {

    if (this.hasAuthenticationOperation()) {

      return throwError(() =>
        new Error(
          'Another authentication operation is in progress.'
        )
      );

    }

    this.loginState.set(true);

    const generation =
      ++this.sessionGeneration;

    return this.sessionApi
      .loginWithGoogle(credential)
      .pipe(

        tap(response => {

          if (
            generation === this.sessionGeneration
          ) {

            this.applySession(response);
            if (response.authenticated) this.publishCrossTab({ type: 'SESSION_ESTABLISHED' });

          }

        }),

        finalize(() => {

          this.loginState.set(false);
          this.syncRefreshScheduler();

        })

      );

  });

}


  // ==========================================
  // SINGLE-FLIGHT SESSION REFRESH
  // ==========================================

  refreshSession():
    Observable<AuthSessionResponse> {

    if (!this.cookieAuthenticationEnabled) {

      return throwError(() =>
        new Error(
          'Cookie authentication is disabled.'
        )
      );

    }

    if (
  this.logoutState() ||
  this.loginState()
) {

      return throwError(() =>
        new Error(
          'Logout is in progress.'
        )
      );

    }

    if (this.refreshRequest$) {

      return this.refreshRequest$;

    }

    const generation = this.sessionGeneration;
    const previousExpiry = this.tokenExpiresAt();
    const previousUserId = this.userState()?.id;
    let rotated = false;

    const request$ = defer(() => {
      this.refreshState.set(true);

      return from(this.refreshLock.runExclusive(async () => {
        this.assertRefreshAllowed(generation);

        let current: AuthSessionResponse | null = null;
        try {
          current = await lastValueFrom(
            this.sessionApi.getCurrentSession().pipe(
              timeout(this.authenticationTimeoutMs)
            )
          );
        } catch (error: unknown) {
          if (!(error instanceof HttpErrorResponse && error.status === 401)) {
            throw error;
          }
        }

        this.assertRefreshAllowed(generation);

        if (current?.authenticated) {
          const expiry = Date.parse(current.session.accessTokenExpiresAt);
          if (previousUserId !== undefined && current.user.id !== previousUserId) {
            // A different account is now using the shared cookies.
            this.clearSessionState();
            if (typeof window !== 'undefined') window.location.reload();
            throw new Error('Authentication account changed in another tab.');
          }
          if (expiry > Date.now() && expiry > previousExpiry) {
            return current;
          }
        }

        // A 401 or unauthenticated access session can still have a valid refresh cookie.
        // The backend decides whether refresh is permitted.
        return lastValueFrom(this.sessionApi.refreshSession().pipe(
          timeout(this.authenticationTimeoutMs),
          tap(response => { rotated = response.authenticated; }),
          catchError((error: unknown) => {
            if (error instanceof HttpErrorResponse && error.status === 409 &&
                error.error?.code === 'CONCURRENT_REFRESH') {
              return this.recoverConcurrentRefresh();
            }
            return throwError(() => error);
          })
        ));
      }));

    }).pipe(

      tap(response => {

        if (
          generation === this.sessionGeneration && !this.logoutState()
        ) {

          if (response.authenticated && previousUserId !== undefined && response.user.id !== previousUserId) {
            this.clearSessionState();
            if (typeof window !== 'undefined') window.location.reload();
            throw new Error('Authentication account changed in another tab.');
          }
          this.applySession(response);
          if (rotated && response.authenticated) this.publishCrossTab({ type: 'SESSION_REFRESHED' });

        }

      }),

      finalize(() => {

        this.refreshState.set(false);

        this.refreshRequest$ = null;

      }),

      shareReplay({
        bufferSize: 1,
        refCount: false
      })

    );

    this.refreshRequest$ = request$;

    return request$;

  }


  // ==========================================
  // RECOVER CONCURRENT REFRESH
  // ==========================================

  private assertRefreshAllowed(generation: number): void {
    if (generation !== this.sessionGeneration || this.logoutState() || this.loginState()) {
      throw new Error('Authentication refresh cancelled.');
    }
  }

  private stopRefreshScheduler(): void {
    this.schedulerStarted = false;
    this.refreshScheduler.stop();
  }

  private syncRefreshScheduler(): void {
    if (!this.cookieAuthenticationEnabled || this.logoutState() || this.loginState()) {
      return;
    }
    if (!this.isLoggedIn()) {
      this.stopRefreshScheduler();
      return;
    }
    this.syncInactivity();
    const deadlines = {
      accessTokenExpiresAt: this.tokenExpiresAt(),
      idleExpiresAt: this.idleExpiresAt(),
      expiresAt: this.sessionExpiresAt()
    };
    if (!this.schedulerStarted || this.refreshScheduler.status() === 'stopped') {
      this.schedulerStarted = true;
      this.refreshScheduler.start(deadlines, signal => this.runScheduledRefresh(signal));
    } else {
      this.refreshScheduler.updateDeadlines(deadlines);
    }
    if (this.browserSubscription && (!this.browserLifecycle.visible() || !this.browserLifecycle.online())) {
      this.refreshScheduler.pause();
    }
  }

  private syncInactivity(): void {
    const coordinator = this.inactivity;
    if (!coordinator || !this.isLoggedIn() || this.logoutState() || this.loginState()) return;
    const deadlines = { idleExpiresAt: this.idleExpiresAt(), expiresAt: this.sessionExpiresAt() };
    if (coordinator.isRunning()) {
      coordinator.updateDeadlines(deadlines);
      return;
    }
    coordinator.start(deadlines, {
      reportActivity: signal => this.reportInactivity(signal),
      validateDeadline: (reason, signal) => this.validateInactivity(reason, signal),
      signOut: () => this.logoutAndNavigate(),
      signInAgain: () => this.logoutAndNavigate(),
      expireSession: async reason => { this.expireSession(reason); }
    });
  }

  private async logoutAndNavigate(): Promise<void> {
    await lastValueFrom(this.logoutSession());
    if (!await this.router.navigateByUrl('/login', { replaceUrl: true })) {
      throw new Error('Login navigation failed.');
    }
  }

  private async reportInactivity(signal: AbortSignal): Promise<AuthActivityReportResult> {
    const generation = this.sessionGeneration;
    const current = () => !signal.aborted && !this.crossTabDestroyed &&
      this.isCurrentSession(generation) && !this.logoutState() && !this.loginState();
    if (!current() || !this.isLoggedIn()) return { outcome: 'cancelled' };
    try {
      const response = await lastValueFrom(this.recordActivity());
      if (!current()) return { outcome: 'cancelled' };
      const idle = Date.parse(response.idleExpiresAt);
      if (!Number.isSafeInteger(idle) || idle <= 0 || idle > this.sessionExpiresAt()) {
        return { outcome: 'temporarily-unavailable' };
      }
      return { outcome: 'reported', idleExpiresAt: this.idleExpiresAt() };
    } catch (error: unknown) {
      if (!current()) return { outcome: 'cancelled' };
      if (this.isInvalidSessionError(error)) {
        this.expireSession();
        return { outcome: 'session-expired' };
      }
      return { outcome: 'temporarily-unavailable' };
    }
  }

  private async validateInactivity(
    reason: AuthInactivityExpirationReason,
    signal: AbortSignal
  ): Promise<AuthDeadlineValidationResult> {
    const generation = this.sessionGeneration;
    const revision = this.sessionRevision;
    const current = () => !signal.aborted && !this.crossTabDestroyed &&
      this.isCurrentSession(generation) && !this.logoutState() && !this.loginState();
    if (!current()) return { outcome: 'cancelled' };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { outcome: 'temporarily-unavailable' };
    }
    try {
      let response: AuthSessionResponse;
      try {
        response = await lastValueFrom(this.sessionApi.getCurrentSession().pipe(timeout(this.authenticationTimeoutMs)));
      } catch (error: unknown) {
        if (this.isInvalidSessionError(error)) throw error;
        if (!(error instanceof HttpErrorResponse && error.status === 401)) throw error;
        if (!current()) return { outcome: 'cancelled' };
        response = await lastValueFrom(this.refreshSession());
        if (!response.authenticated && this.sessionGeneration === generation + 1 && !this.logoutState()) this.expireSession(reason);
      }
      if (!current()) return { outcome: 'cancelled' };
      if (!response.authenticated) {
        // An absent access session alone does not prove refresh is invalid.
        response = await lastValueFrom(this.refreshSession());
        if (!current()) {
          if (!response.authenticated && this.sessionGeneration === generation + 1 && !this.logoutState()) this.expireSession(reason);
          return { outcome: 'cancelled' };
        }
      }
      if (!response.authenticated) return { outcome: 'expired', reason };
      if (this.userState()?.id !== response.user.id) {
        this.clearSessionState();
        if (typeof window !== 'undefined') window.location.reload();
        return { outcome: 'cancelled' };
      }
      if (revision === this.sessionRevision) this.applySession(response);
      return { outcome: 'valid', deadlines: { idleExpiresAt: this.idleExpiresAt(), expiresAt: this.sessionExpiresAt() } };
    } catch (error: unknown) {
      if (!current()) return { outcome: 'cancelled' };
      if (this.isInvalidSessionError(error) && revision === this.sessionRevision) return { outcome: 'expired', reason };
      return { outcome: 'temporarily-unavailable' };
    }
  }

  private async runScheduledRefresh(signal: AbortSignal): Promise<AuthCoordinatedRefreshResult> {
    const trigger = 'proactive' as const;
    const generation = this.sessionGeneration;
    if (signal.aborted || this.logoutState() || this.loginState() || !this.isLoggedIn()) {
      return { outcome: 'cancelled', trigger };
    }
    if (Date.now() >= Math.min(this.idleExpiresAt(), this.sessionExpiresAt())) {
      return { outcome: 'session-expired', trigger };
    }
    try {
      const response = await lastValueFrom(this.refreshSession());
      if (!response.authenticated) {
        if (!this.logoutState() && this.sessionGeneration === generation + 1 && this.authStatus() === 'unauthenticated') {
          this.expireSession();
        }
        return { outcome: 'session-expired', trigger };
      }
      if (signal.aborted || !this.isCurrentSession(generation) || this.logoutState()) {
        return { outcome: 'cancelled', trigger };
      }
      return { outcome: 'refreshed', trigger };
    } catch (error: unknown) {
      if (signal.aborted || !this.isCurrentSession(generation) || this.logoutState()) {
        return { outcome: 'cancelled', trigger };
      }
      if (this.isInvalidSessionError(error)) {
        this.expireSession();
        return { outcome: 'session-expired', trigger };
      }
      return { outcome: 'temporarily-unavailable', trigger };
    }
  }

  private recoverConcurrentRefresh():
    Observable<AuthSessionResponse> {

    return timer(300).pipe(

      switchMap(() =>
        this.sessionApi.getCurrentSession().pipe(timeout(this.authenticationTimeoutMs))
      ),

      catchError((error: unknown) => {

        if (
          error instanceof HttpErrorResponse &&
          error.status === 401
        ) {

          return timer(700).pipe(

            switchMap(() =>
              this.sessionApi.getCurrentSession().pipe(timeout(this.authenticationTimeoutMs))
            )

          );

        }

        return throwError(() => error);

      }),

      catchError((error: unknown) => {

        if (
          error instanceof HttpErrorResponse &&
          error.status === 401
        ) {

          // Do not rotate the refresh token again.
          // Another tab may still be refreshing.

          return throwError(() =>
            new HttpErrorResponse({
              status: 409,
              statusText: 'Concurrent refresh',
              error: {
                code: 'CONCURRENT_REFRESH',
                message:
                  'Session recovery is still in progress.'
              }
            })
          );

        }

        return throwError(() => error);

      })

    );

  }


  // ==========================================
  // REGISTRATION
  // ==========================================

  requestRegistrationCode(email: string): Observable<void> {
    return this.sessionApi.initializeCsrf().pipe(switchMap(() => this.http.post<void>(`${this.apiUrl}/register/code`, { email: email.trim().toLowerCase() })));
  }

  register(
    fullName: string,
    username: string,
    email: string,
    password: string,
    code: string
  ): Observable<RegisterResponse> {

    if (this.legacyAuth) {

      return this.legacyAuth.register(
        fullName,
        username,
        email,
        password, code
      );

    }

    return this.sessionApi
      .initializeCsrf()
      .pipe(

        switchMap(() =>
          this.http.post<RegisterResponse>(
            `${this.apiUrl}/register`,
            {
              fullName: fullName.trim(),
              email: email.trim().toLowerCase(),
              password, code
            }
          )
        )

      );

  }


  // ==========================================
  // FORGOT PASSWORD
  // ==========================================

  forgotPassword(
    email: string
  ): Observable<AuthMessageResponse> {

    if (this.legacyAuth) {

      return this.legacyAuth
        .forgotPassword(email);

    }

    return this.sessionApi
      .initializeCsrf()
      .pipe(

        switchMap(() =>
          this.http.post<AuthMessageResponse>(
            `${this.apiUrl}/forgot-password`,
            {
              email: email.trim().toLowerCase()
            }
          )
        )

      );

  }


  // ==========================================
  // VERIFY PASSWORD RESET CODE
  // ==========================================

  verifyResetCode(
    email: string,
    code: string
  ): Observable<VerifyResetCodeResponse> {

    if (this.legacyAuth) {

      return this.legacyAuth.verifyResetCode(
        email,
        code
      );

    }

    return this.sessionApi
      .initializeCsrf()
      .pipe(

        switchMap(() =>
          this.http.post<VerifyResetCodeResponse>(
            `${this.apiUrl}/verify-reset-code`,
            {
              email: email.trim().toLowerCase(),
              code: code.trim()
            }
          )
        )

      );

  }


  // ==========================================
  // RESET PASSWORD
  // ==========================================

  resetPassword(
    resetProof: string,
    newPassword: string
  ): Observable<AuthMessageResponse> {

    if (this.legacyAuth) {

      return this.legacyAuth.resetPassword(
        resetProof,
        newPassword
      );

    }

    return this.sessionApi
      .initializeCsrf()
      .pipe(

        switchMap(() =>
          this.http.post<AuthMessageResponse>(
            `${this.apiUrl}/reset-password`,
            {
              resetProof,
              newPassword
            }
          )
        )

      );

  }


  // ==========================================
  // GET USER PROFILE
  // ==========================================

  getProfile(): Observable<UserProfile> {

    if (this.legacyAuth) {

      return this.legacyAuth.getProfile();

    }

    const generation =
      this.sessionGeneration;

    return this.http
      .get<UserProfile>(
        `${this.apiUrl}/me`
      )
      .pipe(

        tap(profile => {

          this.applyProfile(
            profile,
            generation
          );

        })

      );

  }


  // ==========================================
  // UPDATE USER PROFILE
  // ==========================================

  updateProfile(
    fullName: string
  ): Observable<UserProfile> {

    if (this.legacyAuth) {

      return this.legacyAuth
        .updateProfile(fullName);

    }

    const generation =
      this.sessionGeneration;

    return this.http
      .put<UserProfile>(
        `${this.apiUrl}/me`,
        {
          fullName: fullName.trim()
        }
      )
      .pipe(

        tap(profile => {

          this.applyProfile(
            profile,
            generation
          );

        })

      );

  }


  // ==========================================
  // RECORD MEANINGFUL USER ACTIVITY
  // ==========================================

  recordActivity():
    Observable<AuthActivityResponse> {

    if (
      !this.cookieAuthenticationEnabled ||
      !this.isLoggedIn() ||
      this.logoutState()
    ) {

      return throwError(() =>
        new Error(
          'No active authentication session.'
        )
      );

    }

    const generation =
      this.sessionGeneration;

    return this.sessionApi
      .recordActivity()
      .pipe(
        timeout(this.authenticationTimeoutMs),

        tap(response => {

          if (
            generation !== this.sessionGeneration || this.logoutState()
          ) {

            return;

          }

          const session =
            this.sessionState();

          if (!session) {
            return;
          }

          const newIdleExpiry =
            Date.parse(response.idleExpiresAt);

          const currentIdleExpiry =
            Date.parse(session.idleExpiresAt);

          const absoluteExpiry =
            Date.parse(session.expiresAt);

          if (
            !Number.isFinite(newIdleExpiry) ||
            newIdleExpiry < currentIdleExpiry ||
            newIdleExpiry > absoluteExpiry
          ) {

            return;

          }

          this.sessionState.set({

  ...session,

  idleExpiresAt:
    response.idleExpiresAt

});

          this.sessionRevision++;
          this.syncRefreshScheduler();
          if (newIdleExpiry > currentIdleExpiry) this.publishCrossTab({ type: 'SESSION_ACTIVITY_UPDATED' });

        })

      );

  }


  // ==========================================
  // ASYNCHRONOUS SERVER LOGOUT
  // ==========================================

  logoutSession(): Observable<void> {

    if (this.legacyAuth) {

  return defer(() => {

    this.legacyAuth?.logout();

    this.navigationHistory.clear();

    return of(undefined);

  });

}

    if (this.loginState()) {
      return throwError(() => new Error('Login is in progress.'));
    }

    if (this.logoutRequest$) {

      return this.logoutRequest$;

    }

    const request$ = defer(() => {

      this.logoutState.set(true);
      this.inactivity?.pauseBrowserActivity();
      this.stopRefreshScheduler();

      const pendingRefresh =
        this.refreshRequest$;

      const pendingOperation$ =
        pendingRefresh
          ? pendingRefresh.pipe(
              map(() => undefined),
              catchError(() => of(undefined))
            )
          : of(undefined);

      return pendingOperation$.pipe(

        switchMap(() =>
          this.sessionApi.logout().pipe(timeout(this.authenticationTimeoutMs))
        )

      );

    }).pipe(

      tap(() => {

        this.clearSessionState();

        this.clearLegacyStorage();
        this.publishCrossTab({ type: 'SESSION_LOGGED_OUT' });

      }),

      finalize(() => {

        this.logoutState.set(false);

        this.logoutRequest$ = null;
        this.syncRefreshScheduler();
        if (this.isLoggedIn()) this.inactivity?.resumeBrowserActivity();

      }),

      shareReplay({
        bufferSize: 1,
        refCount: false
      })

    );

    this.logoutRequest$ = request$;

    return request$;

  }


  // ==========================================
  // TEMPORARY LOGOUT COMPATIBILITY
  // ==========================================

  logout(): void {

    if (this.legacyAuth) {

  this.legacyAuth.logout();

  this.navigationHistory.clear();

  return;

}

    this.logoutSession().subscribe({

      error: () => {

        this.statusState.set('unavailable');

      }

    });

  }


  // ==========================================
  // HANDLE DEFINITIVE SESSION EXPIRATION
  // ==========================================

  expireSession(
    reason: SessionExpirationReason =
      'session-expired',
    notifyOtherTabs = true
  ): void {

    if (this.legacyAuth) {

  this.legacyAuth.handleSessionExpired();

  this.navigationHistory.clear();

  return;

}

    const currentUrl =
      this.router.url;

    this.clearSessionState();

    this.clearLegacyStorage();
    if (notifyOtherTabs) this.publishCrossTab({ type: 'SESSION_EXPIRED', reason });

    const currentPath =
      currentUrl.split(/[?#]/)[0];

    const publicAuthPaths = [

      '/login',

      '/register',

      '/forgot',

      '/forgot-password',

      '/reset-password'

    ];

    if (
      publicAuthPaths.includes(currentPath)
    ) {

      return;

    }

    const returnUrl =
      currentUrl.startsWith('/') &&
      !currentUrl.startsWith('//') &&
      !currentUrl.includes('\\')
        ? currentUrl
        : '/';

    void this.router.navigate(
      ['/login'],
      {
        queryParams: {
          reason,
          returnUrl
        },
        replaceUrl: true
      }
    );

  }


  // ==========================================
  // SESSION IDENTITY AND REVISION
  // ==========================================

  getSessionGeneration(): number {

    return this.sessionGeneration;

  }


  getSessionRevision(): number {

    return this.sessionRevision;

  }


  isCurrentSession(
    generation: number
  ): boolean {

    return (
      generation === this.sessionGeneration
    );

  }


  // ==========================================
  // INVALID SESSION ERROR
  // ==========================================

  isInvalidSessionError(
    error: unknown
  ): boolean {

    return (
      error instanceof HttpErrorResponse &&
      error.status === 401 &&
      error.error?.code === 'SESSION_INVALID'
    );

  }


  // ==========================================
  // TEMPORARY LEGACY COMPATIBILITY
  // ==========================================

  getAccessToken(): string | null {

    return this.legacyAuth
      ?.getAccessToken() ?? null;

  }


  hasStoredSession(): boolean {

    if (this.legacyAuth) {

      return this.legacyAuth
        .hasStoredSession();

    }

    return this.userState() !== null;

  }


  isCurrentAccessToken(
    token: string
  ): boolean {

    return this.legacyAuth
      ?.isCurrentAccessToken(token) ?? false;

  }


  handleSessionExpired(
    expectedToken?: string
  ): void {

    if (this.legacyAuth) {

  this.legacyAuth.handleSessionExpired(expectedToken);

  if (!this.legacyAuth.isLoggedIn()) {

    this.navigationHistory.clear();

  }

  return;

}

    this.expireSession();

  }
  private readonly loginState =
  signal(false);
  readonly isLoggingIn =
  this.loginState.asReadonly();

  private hasAuthenticationOperation(): boolean {

  return (

    this.loginState() ||

    this.logoutRequest$ !== null ||

    this.refreshRequest$ !== null ||

    this.initializationRequest$ !== null

  );

}


  private applySession(
    response: AuthSessionResponse
  ): void {

    if (!response.authenticated) {

      this.clearSessionState();

      return;

    }

    const user = response.user;

    const session = response.session;

    if (!user || !session) {

      throw new Error(
        'Invalid authentication response.'
      );

    }

    const accessExpiry =
      Date.parse(session.accessTokenExpiresAt);

    const idleExpiry =
      Date.parse(session.idleExpiresAt);

    const absoluteExpiry =
      Date.parse(session.expiresAt);

    if (
      !Number.isFinite(accessExpiry) ||
      !Number.isFinite(idleExpiry) ||
      !Number.isFinite(absoluteExpiry) ||
      accessExpiry > absoluteExpiry ||
      idleExpiry > absoluteExpiry
    ) {

      throw new Error(
        'Invalid authentication session metadata.'
      );

    }

    if (
      !Number.isSafeInteger(user.id) ||
      user.id <= 0 ||
      typeof user.email !== 'string' ||
      typeof user.fullName !== 'string' ||
      typeof user.role !== 'string'
    ) {

      throw new Error(
        'Invalid authenticated user.'
      );

    }

    this.userState.set({

      id: user.id,

      fullName: user.fullName,

      username: user.email.split('@')[0],

      email: user.email,

      role: user.role

    });

    this.sessionState.set({

      accessTokenExpiresAt:
        session.accessTokenExpiresAt,

      idleExpiresAt:
        session.idleExpiresAt,

      expiresAt:
        session.expiresAt

    });

    this.sessionRevision++;

    this.statusState.set('authenticated');
    this.syncRefreshScheduler();

  }


  // ==========================================
  // APPLY USER PROFILE
  // ==========================================

  private applyProfile(
    profile: UserProfile,
    generation: number
  ): void {

    if (
      generation !== this.sessionGeneration
    ) {

      return;

    }

    const currentUser =
      this.userState();

    if (
      !currentUser ||
      currentUser.id !== profile.id
    ) {

      return;

    }

    this.userState.set({

      id: profile.id,

      fullName: profile.fullName,

      username: profile.email.split('@')[0],

      email: profile.email,

      role: profile.role

    });

  }


private clearSessionState(): void {

  this.navigationHistory.clear();

  this.inactivity?.stop();

  this.stopRefreshScheduler();

  this.sessionGeneration++;

  this.sessionRevision++;

  this.userState.set(null);

  this.sessionState.set(null);

  this.statusState.set('unauthenticated');

}


  // ==========================================
  // REMOVE LEGACY BROWSER STORAGE
  // ==========================================

  private clearLegacyStorage(): void {

    const keys = [

      'tutor_ai_access_token',

      'tutor_ai_token_expiry',

      'tutor_ai_authenticated_user',

      'tutor_ai_demo_user'

    ];

    for (const key of keys) {

      try {

        sessionStorage.removeItem(key);

        localStorage.removeItem(key);

      } catch {

        // Browser storage may be unavailable.
        // Cookie authentication does not depend on it.

      }

    }

  }

}
