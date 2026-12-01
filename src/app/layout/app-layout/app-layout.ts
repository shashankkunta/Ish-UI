import {
  Component,
  ElementRef,
  HostListener,
  computed,
  inject,
  signal
} from '@angular/core';
import {
  IshAssistant
} from '../../features/ish-assistant/ish-assistant';
import { MatIcon } from '@angular/material/icon';

import {
  MatRippleModule
} from '@angular/material/core';

import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet
} from '@angular/router';

import {
  HttpErrorResponse
} from '@angular/common/http';

import {
  toSignal
} from '@angular/core/rxjs-interop';

import {
  filter,
  firstValueFrom,
  map,
  startWith
} from 'rxjs';

import { Auth } from '../../core/services/auth';


type NavigationSection =
  | 'dashboard'
  | 'exams'
  | 'learning-path'
  | 'learning'
  | 'classroom'
  | 'ask-ish'
  | 'account'
  | null;


@Component({
  selector: 'app-layout',
  standalone: true,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatRippleModule,
    MatIcon,
    IshAssistant
  ],
  templateUrl: './app-layout.html',
  styleUrl: './app-layout.scss'
})
export class AppLayout {

  private readonly auth = inject(Auth);

  private readonly router = inject(Router);

  private readonly elementRef =
    inject(ElementRef<HTMLElement>);

  readonly currentUser =
    this.auth.currentUser;

  private readonly logoutPending =
    signal(false);

  readonly isLoggingOut = computed(() =>
    this.logoutPending() ||
    this.auth.isLoggingOut()
  );

  readonly logoutError = signal('');

  readonly ishAssistantAvailable = computed(() =>
  this.auth.isLoggedIn() &&
  this.auth.currentUser() !== null &&
  !this.isLoggingOut() &&
  !this.auth.isLoggingIn() &&
  this.activeSection() !== 'ask-ish'
);

  readonly profileMenuOpen = signal(false);


  // =====================================
  // CURRENT ROUTE
  // =====================================

  private readonly currentUrl = toSignal(

    this.router.events.pipe(

      filter(
        (event): event is NavigationEnd =>
          event instanceof NavigationEnd
      ),

      map(event => event.urlAfterRedirects),

      startWith(this.router.url)

    ),

    {
      initialValue: this.router.url
    }

  );


  // =====================================
  // ACTIVE NAVIGATION SECTION
  // =====================================

  readonly activeSection =
    computed<NavigationSection>(() => {

      const url = this.currentUrl() ?? '/';

      const path = url.split(/[?#]/)[0];


      // Dashboard

      if (path === '/' || path === '') {

        return 'dashboard';

      }

      // Ask Ish

if (
  path === '/ask-ish' ||
  path.startsWith('/ask-ish/')
) {

  return 'ask-ish';

}


      // Account Settings

      if (
        path === '/account' ||
        path.startsWith('/account/')
      ) {

        return 'account';

      }


      // Exams and related pages

      if (
        path === '/exams' ||
        path.startsWith('/exams/') ||
        path === '/exams-analytics' ||
        path.startsWith('/exams-analytics/') ||
        path === '/adaptive-practice' ||
        path.startsWith('/adaptive-practice/')
      ) {

        return 'exams';

      }


      // Learning Path and generated courses

      if (
        path === '/learning-path' ||
        path.startsWith('/learning-path/')
      ) {

        return 'learning-path';

      }


      // Learning Library

      if (
        path === '/learning' ||
        path.startsWith('/learning/')
      ) {

        return 'learning';

      }


      // AI Classroom

      if (
        path === '/classroom' ||
        path.startsWith('/classroom/')
      ) {

        return 'classroom';

      }

      return null;

    });


  // =====================================
  // CHECK ACTIVE SECTION
  // =====================================

  isActive(section: NavigationSection): boolean {

    return this.activeSection() === section;

  }


  // =====================================
  // PROFILE MENU
  // =====================================

  toggleProfileMenu(): void {

    if (this.isLoggingOut()) {
      return;
    }

    this.profileMenuOpen.update(
      open => !open
    );

  }


  closeProfileMenu(): void {

    this.profileMenuOpen.set(false);

  }


  openAccountSettings(): void {

    if (this.isLoggingOut()) {
      return;
    }

    this.closeProfileMenu();

    void this.router.navigateByUrl('/account');

  }


  // =====================================
  // ASYNCHRONOUS LOGOUT
  // =====================================

  async logout(): Promise<void> {

    if (
      this.isLoggingOut() ||
      this.auth.isLoggingIn()
    ) {
      return;
    }

    this.logoutError.set('');

    this.logoutPending.set(true);

    this.closeProfileMenu();

    try {

      // Wait for authentication logout.
      // Legacy mode clears browser storage.
      // Cookie mode revokes the server session
      // and clears authentication cookies.

      await firstValueFrom(
        this.auth.logoutSession()
      );

    } catch (error: unknown) {

      this.handleLogoutError(error);

      // Allow the student to retry logout.

      this.profileMenuOpen.set(true);

      this.logoutPending.set(false);

      return;

    }


    // =====================================
    // NAVIGATE ONLY AFTER SUCCESSFUL LOGOUT
    // =====================================

    try {

      const navigated =
        await this.router.navigateByUrl(
          '/login',
          {
            replaceUrl: true
          }
        );

      if (!navigated) {

        this.logoutError.set(
          'You have signed out, but the login page could not be opened.'
        );

        this.profileMenuOpen.set(true);

      }

    } catch {

      this.logoutError.set(
        'You have signed out, but the login page could not be opened.'
      );

      this.profileMenuOpen.set(true);

    } finally {

      this.logoutPending.set(false);

    }

  }


  // =====================================
  // LOGOUT ERROR HANDLING
  // =====================================

  private handleLogoutError(
    error: unknown
  ): void {

    if (error instanceof HttpErrorResponse) {

      switch (error.status) {

        case 0:

          this.logoutError.set(
            'Cannot connect to the server. Please try signing out again.'
          );

          return;


        case 403:

          this.logoutError.set(
            'The sign-out request was rejected. Please try again.'
          );

          return;


        case 429:

          this.logoutError.set(
            'Too many requests. Please wait before trying again.'
          );

          return;


        case 500:
        case 502:
        case 503:
        case 504:

          this.logoutError.set(
            'The authentication service is temporarily unavailable. Please try again.'
          );

          return;

      }

    }

    this.logoutError.set(
      'Unable to sign out. Please try again.'
    );

  }


  // =====================================
  // DISMISS LOGOUT ERROR
  // =====================================

  dismissLogoutError(): void {

    this.logoutError.set('');

  }


  // =====================================
  // CLOSE PROFILE MENU ON OUTSIDE CLICK
  // =====================================

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {

    if (!this.profileMenuOpen()) {
      return;
    }

    const target = event.target;

    if (!(target instanceof Node)) {
      return;
    }

    const menu = this.elementRef.nativeElement
      .querySelector('.profile-menu');

    if (menu && !menu.contains(target)) {

      this.closeProfileMenu();

    }

  }


  // =====================================
  // ESCAPE KEY
  // =====================================

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {

    this.closeProfileMenu();

  }

}