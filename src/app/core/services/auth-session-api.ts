import {
  Injectable,
  inject
} from '@angular/core';

import {
  HttpClient,
  HttpContext,
  HttpContextToken
} from '@angular/common/http';

import {
  Observable,
  switchMap
} from 'rxjs';

import {
  AuthSessionResponse,
  AuthActivityResponse
} from '../models/auth.models';

import {
  environment
} from '../../../environments/environment';


// ==========================================
// SKIP AUTOMATIC AUTHENTICATION RECOVERY
// ==========================================

export const SKIP_AUTH_RECOVERY =
  new HttpContextToken<boolean>(() => false);


@Injectable({
  providedIn: 'root'
})
export class AuthSessionApi {

  private readonly http = inject(HttpClient);

  private readonly apiUrl =
    `${environment.apiUrl}/auth`;


  // ==========================================
  // INITIALIZE CSRF TOKEN
  // ==========================================

  initializeCsrf(): Observable<void> {

    return this.http.get<void>(
      `${this.apiUrl}/csrf`,
      {
        context: this.authContext(),
        withCredentials: true
      }
    );

  }


  // ==========================================
  // EMAIL / PASSWORD LOGIN
  // ==========================================

  login(
    email: string,
    password: string
  ): Observable<AuthSessionResponse> {

    return this.initializeCsrf().pipe(

      switchMap(() =>
        this.http.post<AuthSessionResponse>(
          `${this.apiUrl}/login`,
          {
            email: email.trim().toLowerCase(),
            password
          },
          {
            context: this.authContext(),
            withCredentials: true
          }
        )
      )

    );

  }


  // ==========================================
  // GOOGLE LOGIN
  // ==========================================

  loginWithGoogle(
    credential: string
  ): Observable<AuthSessionResponse> {

    return this.initializeCsrf().pipe(

      switchMap(() =>
        this.http.post<AuthSessionResponse>(
          `${this.apiUrl}/google`,
          {
            credential
          },
          {
            context: this.authContext(),
            withCredentials: true
          }
        )
      )

    );

  }


  // ==========================================
  // RESTORE CURRENT SESSION
  // ==========================================

  getCurrentSession():
    Observable<AuthSessionResponse> {

    return this.http.get<AuthSessionResponse>(
      `${this.apiUrl}/session`,
      {
        context: this.authContext(),
        withCredentials: true
      }
    );

  }


  // ==========================================
  // REFRESH AUTHENTICATION SESSION
  // ==========================================

  refreshSession():
    Observable<AuthSessionResponse> {

    return this.initializeCsrf().pipe(

      switchMap(() =>
        this.http.post<AuthSessionResponse>(
          `${this.apiUrl}/refresh`,
          {},
          {
            context: this.authContext(),
            withCredentials: true
          }
        )
      )

    );

  }


  // ==========================================
  // SERVER-SIDE LOGOUT
  // ==========================================

  logout(): Observable<void> {

    return this.initializeCsrf().pipe(

      switchMap(() =>
        this.http.post<void>(
          `${this.apiUrl}/logout`,
          {},
          {
            context: this.authContext(),
            withCredentials: true
          }
        )
      )

    );

  }


  // ==========================================
  // RECORD MEANINGFUL USER ACTIVITY
  // ==========================================

  recordActivity():
    Observable<AuthActivityResponse> {

    return this.http.post<AuthActivityResponse>(
      `${this.apiUrl}/activity`,
      {},
      {
        withCredentials: true
      }
    );

  }


  // ==========================================
  // INTERNAL HTTP CONTEXT
  // ==========================================

  private authContext(): HttpContext {

    return new HttpContext().set(
      SKIP_AUTH_RECOVERY,
      true
    );

  }

}