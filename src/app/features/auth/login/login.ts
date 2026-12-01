import {
  Component,
  ElementRef,
  OnInit,
  AfterViewInit,
  OnDestroy,
  ViewChild,
  computed,
  inject,
  signal
} from '@angular/core';

import { MatIcon } from '@angular/material/icon';

import {
  FormsModule,
  NgForm
} from '@angular/forms';

import {
  ActivatedRoute,
  Router,
  RouterLink
} from '@angular/router';

import {
  HttpErrorResponse
} from '@angular/common/http';

import {
  firstValueFrom
} from 'rxjs';

import { Auth } from '../../../core/services/auth';

import {
  environment
} from '../../../../environments/environment';


interface GoogleCredentialResponse {
  credential: string;
  select_by?: string;
}

interface GoogleIdentityApi {
  accounts: {
    id: {
      initialize(options: {
        client_id: string;
        callback: (
          response: GoogleCredentialResponse
        ) => void;
      }): void;

      renderButton(
        element: HTMLElement,
        options: {
          theme?: string;
          size?: string;
          shape?: string;
          text?: string;
          width?: number;
        }
      ): void;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleIdentityApi;
  }
}


@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    MatIcon
  ],
  templateUrl: './login.html',
  styleUrl: './login.scss'
})
export class Login
  implements OnInit, AfterViewInit, OnDestroy {

  private readonly router = inject(Router);

  private readonly auth = inject(Auth);

  private readonly activatedRoute =
    inject(ActivatedRoute);

  @ViewChild('googleButton')
  googleButton?: ElementRef<HTMLDivElement>;

  email = '';
  password = '';

  readonly showPassword = signal(false);

  readonly loading = signal(false);

  readonly googleLoading = signal(false);

  readonly googleReady = signal(false);

  readonly errorMessage = signal('');

  private destroyed = false;


  // =========================================
  // REGISTRATION SUCCESS
  // =========================================

  readonly registrationSuccess = computed(
    () =>
      this.activatedRoute.snapshot.queryParamMap
        .get('registered') === 'true'
  );


  // =========================================
  // COMPONENT LIFECYCLE
  // =========================================

  ngOnInit(): void {
    this.destroyed = false;
  }


  async ngAfterViewInit(): Promise<void> {
    await this.initializeGoogleLogin();
  }


  ngOnDestroy(): void {
    this.destroyed = true;
  }


  togglePassword(): void {
    this.showPassword.update(value => !value);
  }


  // =========================================
  // EMAIL / PASSWORD LOGIN
  // =========================================

  async onLogin(form: NgForm): Promise<void> {

    if (
      this.destroyed ||
      this.loading() ||
      this.googleLoading() ||
      this.auth.isLoggingIn() ||
      this.auth.isLoggingOut()
    ) {
      return;
    }

    if (form.invalid) {

      form.control.markAllAsTouched();

      return;
    }

    this.errorMessage.set('');

    this.loading.set(true);

    try {

      const response = await firstValueFrom(
        this.auth.login(
          this.email.trim(),
          this.password
        )
      );

      if (this.destroyed) {
        return;
      }

      await this.completeLogin(response);

    } catch (error: unknown) {

      if (!this.destroyed) {

        this.handleLoginError(error, false);

      }

    } finally {

      if (!this.destroyed) {

        this.loading.set(false);

      }

    }
  }


  // =========================================
  // GOOGLE IDENTITY SERVICES
  // =========================================

  private async initializeGoogleLogin():
    Promise<void> {

    if (!environment.googleClientId) {

      this.googleReady.set(false);

      return;
    }

    try {

      await this.waitForGoogleScript();

      if (
        this.destroyed ||
        !this.googleButton
      ) {
        return;
      }

      const google = window.google;

      if (!google) {

        throw new Error(
          'Google Identity Services is unavailable'
        );

      }

      google.accounts.id.initialize({

        client_id: environment.googleClientId,

        callback: response => {

          void this.onGoogleCredential(
            response.credential
          );

        }

      });

      google.accounts.id.renderButton(
        this.googleButton.nativeElement,
        {
          theme: 'outline',
          size: 'large',
          shape: 'rectangular',
          text: 'continue_with',
          width: 320
        }
      );

      this.googleReady.set(true);

    } catch (error) {

      console.error(
        'Unable to initialize Google Sign-In:',
        error
      );

      if (!this.destroyed) {

        this.googleReady.set(false);

      }

    }
  }


  // =========================================
  // WAIT FOR GOOGLE SCRIPT
  // =========================================

  private waitForGoogleScript(): Promise<void> {

    return new Promise((resolve, reject) => {

      if (window.google?.accounts?.id) {

        resolve();

        return;
      }

      const script =
        document.querySelector<HTMLScriptElement>(
          'script[src="https://accounts.google.com/gsi/client"]'
        );

      if (!script) {

        reject(
          new Error(
            'Google Identity Services script is missing'
          )
        );

        return;
      }

      let settled = false;

      const cleanup = () => {

        script.removeEventListener(
          'load',
          onLoad
        );

        script.removeEventListener(
          'error',
          onError
        );

        clearTimeout(timeoutId);

      };

      const finish = (error?: Error) => {

        if (settled) {
          return;
        }

        settled = true;

        cleanup();

        if (error) {

          reject(error);

        } else {

          resolve();

        }
      };

      const onLoad = () => {

        if (window.google?.accounts?.id) {

          finish();

        } else {

          finish(
            new Error(
              'Google Identity Services did not initialize'
            )
          );

        }
      };

      const onError = () => {

        finish(
          new Error(
            'Google Identity Services failed to load'
          )
        );

      };

      const timeoutId = setTimeout(() => {

        finish(
          new Error(
            'Google Identity Services timed out'
          )
        );

      }, 10000);

      script.addEventListener(
        'load',
        onLoad
      );

      script.addEventListener(
        'error',
        onError
      );

      if (window.google?.accounts?.id) {

        finish();

      }
    });
  }


  // =========================================
  // GOOGLE LOGIN CALLBACK
  // =========================================

  private async onGoogleCredential(
    credential: string
  ): Promise<void> {

    if (
      this.destroyed ||
      this.loading() ||
      this.googleLoading() ||
      this.auth.isLoggingIn() ||
      this.auth.isLoggingOut()
    ) {
      return;
    }

    if (!credential?.trim()) {

      this.errorMessage.set(
        'Google authentication returned an invalid credential.'
      );

      return;
    }

    this.errorMessage.set('');

    this.googleLoading.set(true);

    try {

      const response = await firstValueFrom(
        this.auth.loginWithGoogle(credential)
      );

      if (this.destroyed) {
        return;
      }

      await this.completeLogin(response);

    } catch (error: unknown) {

      if (!this.destroyed) {

        this.handleLoginError(error, true);

      }

    } finally {

      if (!this.destroyed) {

        this.googleLoading.set(false);

      }

    }
  }


  // =========================================
  // COMPLETE AUTHENTICATION
  // =========================================

  private async completeLogin(
    response: unknown
  ): Promise<void> {

    if (this.destroyed) {
      return;
    }

    // =======================================
    // COOKIE AUTHENTICATION
    // =======================================

    if (this.auth.cookieAuthenticationEnabled) {

      if (
        typeof response !== 'object' ||
        response === null ||
        !('authenticated' in response) ||
        response.authenticated !== true ||
        !this.auth.isLoggedIn()
      ) {

        throw new Error(
          'Authentication session could not be established.'
        );

      }

      // The Auth service already restored the
      // authenticated user and session metadata.
      // No additional profile request is required.

    } else {

      // =====================================
      // LEGACY AUTHENTICATION
      // =====================================

      await firstValueFrom(
        this.auth.getProfile()
      );

      if (!this.auth.isLoggedIn()) {

        throw new Error(
          'Authentication could not be established.'
        );

      }

    }

    if (this.destroyed) {
      return;
    }

    this.password = '';

    await this.navigateAfterLogin();

  }


  // =========================================
  // NAVIGATION
  // =========================================

  private async navigateAfterLogin():
    Promise<void> {

    if (this.destroyed) {
      return;
    }

    const returnUrl =
      this.activatedRoute.snapshot.queryParamMap
        .get('returnUrl');

    const destination =
      this.getSafeReturnUrl(returnUrl);

    const navigated =
      await this.router.navigateByUrl(
        destination,
        {
          replaceUrl: true
        }
      );

    if (!navigated && !this.destroyed) {

      this.errorMessage.set(
        'Unable to open your learning workspace.'
      );

    }
  }


  // =========================================
  // VALIDATE RETURN URL
  // =========================================

  private getSafeReturnUrl(
    returnUrl: string | null
  ): string {

    if (
      !returnUrl ||
      !returnUrl.startsWith('/') ||
      returnUrl.startsWith('//') ||
      returnUrl.includes('\\') ||
      /[\u0000-\u001F\u007F]/.test(returnUrl)
    ) {
      return '/';
    }

    try {

      const parsedUrl = new URL(
        returnUrl,
        window.location.origin
      );

      if (
        parsedUrl.origin !==
        window.location.origin
      ) {
        return '/';
      }

      const path = parsedUrl.pathname;

      const publicAuthPaths = [

        '/login',

        '/register',

        '/forgot',

        '/forgot-password',

        '/reset-password'

      ];

      if (
        publicAuthPaths.some(
          authPath =>
            path === authPath ||
            path.startsWith(`${authPath}/`)
        )
      ) {
        return '/';
      }

      return returnUrl;

    } catch {

      return '/';

    }
  }


  // =========================================
  // ERROR HANDLING
  // =========================================

  private handleLoginError(
    error: unknown,
    isGoogleLogin: boolean
  ): void {

    if (this.destroyed) {
      return;
    }

    if (!(error instanceof HttpErrorResponse)) {

      this.errorMessage.set(
        'Unable to sign in. Please try again.'
      );

      return;
    }

    switch (error.status) {

      case 400:

        this.errorMessage.set(
          isGoogleLogin
            ? 'Google sign-in request was invalid.'
            : 'Please enter a valid email and password.'
        );

        break;

      case 401:

        this.errorMessage.set(
          isGoogleLogin
            ? 'Google authentication failed. Please try again.'
            : 'Invalid email or password.'
        );

        break;

      case 403:

        this.errorMessage.set(
          'Sign-in was denied. Please try again or contact support.'
        );

        break;

      case 409:

        this.errorMessage.set(
          'Unable to complete sign-in because of an account or session conflict.'
        );

        break;

      case 429:

        this.errorMessage.set(
          'Too many sign-in attempts. Please try again later.'
        );

        break;

      case 0:

        this.errorMessage.set(
          'Cannot connect to the server. Please try again.'
        );

        break;

      case 502:
      case 503:
      case 504:

        this.errorMessage.set(
          'The authentication service is temporarily unavailable. Please try again.'
        );

        break;

      default:

        this.errorMessage.set(
          'Unable to sign in. Please try again.'
        );

    }
  }

}