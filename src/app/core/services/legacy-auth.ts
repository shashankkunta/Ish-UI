import {
  Injectable,
  computed,
  inject,
  signal
} from '@angular/core';

import {
  HttpClient
} from '@angular/common/http';

import {
  Observable,
  tap
} from 'rxjs';
import { Router } from '@angular/router';

import { environment } from '../../../environments/environment';

export interface AuthUser {
  id: number;
  fullName: string;
  username: string;
  email: string;
  role: string;
}

export interface LoginResponse {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  userId: number;
  fullName: string;
  email: string;
  role: string;
}

export interface RegisterResponse {
  id: number;
  fullName: string;
  email: string;
  role: string;
  message: string;
}

export interface UserProfile {
  id: number;
  fullName: string;
  email: string;
  role: string;
  createdAt: string;
}

export interface AuthMessageResponse {
  message: string;
}

export interface VerifyResetCodeResponse {
  verified: boolean;
  resetProof: string | null;
}

@Injectable({
  providedIn: 'root'
})
export class LegacyAuth {

  private readonly http = inject(HttpClient);

  private readonly tokenKey =
    'tutor_ai_access_token';

  private readonly expiryKey =
    'tutor_ai_token_expiry';

  private readonly userKey =
    'tutor_ai_authenticated_user';

  private readonly apiUrl =
    `${environment.apiUrl}/auth`;
    private readonly router = inject(Router);

private sessionExpirationTimer:
  ReturnType<typeof setTimeout> | null = null;

private sessionExpirationInProgress = false;

  private readonly tokenState = signal<string | null>(
    sessionStorage.getItem(this.tokenKey)
  );

  private readonly userState = signal<AuthUser | null>(
    this.restoreUser()
  );

  private readonly tokenExpiryState = signal<number>(
  Number(
    sessionStorage.getItem(this.expiryKey) || 0
  )
);
constructor() {

  this.scheduleSessionExpiration();

}

readonly tokenExpiresAt =
  this.tokenExpiryState.asReadonly();

  readonly currentUser = this.userState.asReadonly();

  readonly isLoggedIn = computed(() => {

  const token = this.tokenState();

  const user = this.currentUser();

  const expiresAt = this.tokenExpiryState();

  return (
    token !== null &&
    user !== null &&
    Number.isFinite(expiresAt) &&
    Date.now() < expiresAt
  );

});
  // -------------------------------
  // REGISTRATION
  // -------------------------------

  register(
    fullName: string,
    username: string,
    email: string,
    password: string,
    code: string
  ): Observable<RegisterResponse> {

    // Backend does not store usernames yet.
    return this.http.post<RegisterResponse>(
      `${this.apiUrl}/register`,
      {
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        password, code
      }
    );
  }

  // -------------------------------
  // LOGIN
  // -------------------------------

  login(
    email: string,
    password: string
  ): Observable<LoginResponse> {

    return this.http.post<LoginResponse>(
      `${this.apiUrl}/login`,
      {
        email: email.trim().toLowerCase(),
        password
      }
    ).pipe(
      tap(response => this.saveSession(response))
    );
  }

  loginWithGoogle(
    credential: string
  ): Observable<LoginResponse> {

    return this.http.post<LoginResponse>(
      `${this.apiUrl}/google`,
      { credential }
    ).pipe(
      tap(response => this.saveSession(response))
    );
  }

  // -------------------------------
  // FORGOT PASSWORD
  // -------------------------------

  forgotPassword(
    email: string
  ): Observable<AuthMessageResponse> {

    return this.http.post<AuthMessageResponse>(
      `${this.apiUrl}/forgot-password`,
      {
        email: email.trim().toLowerCase()
      }
    );
  }

  verifyResetCode(
    email: string,
    code: string
  ): Observable<VerifyResetCodeResponse> {

    return this.http.post<VerifyResetCodeResponse>(
      `${this.apiUrl}/verify-reset-code`,
      {
        email: email.trim().toLowerCase(),
        code: code.trim()
      }
    );
  }

  resetPassword(
    resetProof: string,
    newPassword: string
  ): Observable<AuthMessageResponse> {

    return this.http.post<AuthMessageResponse>(
      `${this.apiUrl}/reset-password`,
      {
        resetProof,
        newPassword
      }
    );
  }

  // -------------------------------
  // PROFILE
  // -------------------------------

  getProfile(): Observable<UserProfile> {

    return this.http.get<UserProfile>(
      `${this.apiUrl}/me`
    ).pipe(
      tap(profile => this.updateStoredUser(profile))
    );
  }

  updateProfile(
    fullName: string
  ): Observable<UserProfile> {

    return this.http.put<UserProfile>(
      `${this.apiUrl}/me`,
      {
        fullName: fullName.trim()
      }
    ).pipe(
      tap(profile => this.updateStoredUser(profile))
    );
  }

  private updateStoredUser(
    profile: UserProfile
  ): void {

    const user: AuthUser = {
      id: profile.id,
      fullName: profile.fullName,
      username: profile.email.split('@')[0],
      email: profile.email,
      role: profile.role
    };

    this.userState.set(user);

    sessionStorage.setItem(
      this.userKey,
      JSON.stringify(user)
    );
  }

  private saveSession(
  response: LoginResponse
): void {

  const expiresAt =
    Date.now() + response.expiresIn * 1000;

  const user: AuthUser = {
    id: response.userId,
    fullName: response.fullName,
    username: response.email.split('@')[0],
    email: response.email,
    role: response.role
  };

  this.clearSessionExpirationTimer();

  this.sessionExpirationInProgress = false;

  sessionStorage.setItem(
    this.tokenKey,
    response.accessToken
  );

  sessionStorage.setItem(
    this.expiryKey,
    expiresAt.toString()
  );

  sessionStorage.setItem(
    this.userKey,
    JSON.stringify(user)
  );

  this.tokenExpiryState.set(expiresAt);

  this.tokenState.set(response.accessToken);

  this.userState.set(user);

  this.scheduleSessionExpiration();

}

  private restoreUser(): AuthUser | null {

    try {

      const stored =
        sessionStorage.getItem(this.userKey);

      if (!stored) {
        return null;
      }

      const user: unknown = JSON.parse(stored);

      if (
        typeof user !== 'object' ||
        user === null ||
        !('id' in user) ||
        !('fullName' in user) ||
        !('username' in user) ||
        !('email' in user) ||
        !('role' in user) ||
        typeof user.id !== 'number' ||
        typeof user.fullName !== 'string' ||
        typeof user.username !== 'string' ||
        typeof user.email !== 'string' ||
        typeof user.role !== 'string'
      ) {
        return null;
      }

      return {
        id: user.id,
        fullName: user.fullName,
        username: user.username,
        email: user.email,
        role: user.role
      };

    } catch {
      return null;
    }
  }

  getAccessToken(): string | null {

  const token = this.tokenState();

  const expiresAt = this.tokenExpiryState();

  if (!token) {
    return null;
  }

  if (
    !Number.isFinite(expiresAt) ||
    Date.now() >= expiresAt
  ) {

    this.handleSessionExpired(token);

    return null;

  }

  return token;

}

  logout(): void {

  this.clearSessionExpirationTimer();

  sessionStorage.removeItem(this.tokenKey);

  sessionStorage.removeItem(this.expiryKey);

  sessionStorage.removeItem(this.userKey);

  sessionStorage.removeItem('tutor_ai_demo_user');

  this.tokenExpiryState.set(0);

  this.tokenState.set(null);

  this.userState.set(null);

}

  private scheduleSessionExpiration(): void {

  this.clearSessionExpirationTimer();

  const token = this.tokenState();

  if (!token) {
    return;
  }

  const expiresAt = this.tokenExpiryState();

  const remainingTime =
    expiresAt - Date.now();

  if (
    !Number.isFinite(remainingTime) ||
    remainingTime <= 0
  ) {

    this.sessionExpirationTimer = setTimeout(() => {

      this.handleSessionExpired(token);

    }, 0);

    return;

  }

  this.sessionExpirationTimer = setTimeout(() => {

    this.sessionExpirationTimer = null;

    if (this.tokenState() !== token) {
      return;
    }

    if (Date.now() >= this.tokenExpiryState()) {

      this.handleSessionExpired(token);

    } else {

      this.scheduleSessionExpiration();

    }

  }, Math.min(remainingTime, 2_147_483_647));

}


private clearSessionExpirationTimer(): void {

  if (this.sessionExpirationTimer !== null) {

    clearTimeout(this.sessionExpirationTimer);

    this.sessionExpirationTimer = null;

  }

}


hasStoredSession(): boolean {

  return (
    this.tokenState() !== null ||
    this.userState() !== null
  );

}


isCurrentAccessToken(
  token: string
): boolean {

  return this.tokenState() === token;

}


handleSessionExpired(
  expectedToken?: string
): void {

  // Ignore responses belonging to an older session.
  if (
    expectedToken !== undefined &&
    this.tokenState() !== expectedToken
  ) {
    return;
  }

  // Prevent multiple simultaneous 401 responses
  // from triggering multiple redirects.
  if (this.sessionExpirationInProgress) {
    return;
  }

  if (!this.hasStoredSession()) {
    return;
  }

  this.sessionExpirationInProgress = true;

  const currentUrl = this.router.url;

  const currentPath =
    currentUrl.split(/[?#]/)[0];

  const publicAuthPaths = [
    '/login',
    '/register',
    '/forgot',
    '/forgot-password',
    '/reset-password'
  ];

  const isPublicAuthPage =
    publicAuthPaths.includes(currentPath);

  this.logout();

  if (isPublicAuthPage) {
    return;
  }

  void this.router.navigate(
    ['/login'],
    {
      queryParams: {
        reason: 'session-expired',
        returnUrl: currentUrl
      },
      replaceUrl: true
    }
  );

}
}
