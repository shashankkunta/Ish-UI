import {
  Injectable,
  OnDestroy,
  PLATFORM_ID,
  inject,
  signal
} from '@angular/core';

import {
  isPlatformBrowser
} from '@angular/common';

import {
  Subject
} from 'rxjs';


// ==========================================
// BROWSER LIFECYCLE EVENTS
// ==========================================

export type AuthBrowserEvent =
  | 'hidden'
  | 'visible'
  | 'offline'
  | 'online'
  | 'focus'
  | 'pageshow';


// ==========================================
// BROWSER LIFECYCLE SERVICE
// ==========================================

@Injectable({
  providedIn: 'root'
})
export class AuthBrowserLifecycle
  implements OnDestroy {

  private readonly browser =
    isPlatformBrowser(inject(PLATFORM_ID));

  private initialized = false;

  private destroyed = false;


  // ========================================
  // BROWSER STATE
  // ========================================

  private readonly visibleState =
    signal(false);

  private readonly onlineState =
    signal(false);

  readonly visible =
    this.visibleState.asReadonly();

  readonly online =
    this.onlineState.asReadonly();


  // ========================================
  // LIFECYCLE EVENT STREAM
  // ========================================

  private readonly subject =
    new Subject<AuthBrowserEvent>();

  readonly events$ =
    this.subject.asObservable();


  // ========================================
  // INITIALIZE BROWSER LISTENERS
  // ========================================

  initialize(): void {

    if (
      !this.browser ||
      this.initialized ||
      this.destroyed
    ) {
      return;
    }

    this.initialized = true;

    this.readState();

    document.addEventListener(
      'visibilitychange',
      this.onVisibility
    );

    window.addEventListener(
      'online',
      this.onOnline
    );

    window.addEventListener(
      'offline',
      this.onOffline
    );

    window.addEventListener(
      'focus',
      this.onFocus
    );

    window.addEventListener(
      'pageshow',
      this.onPageShow
    );

  }


  // ========================================
  // READ CURRENT BROWSER STATE
  // ========================================

  private readState(): void {

    this.visibleState.set(
      document.visibilityState === 'visible'
    );

    this.onlineState.set(
      navigator.onLine !== false
    );

  }


  // ========================================
  // EMIT LIFECYCLE EVENT
  // ========================================

  private emit(
    event: AuthBrowserEvent
  ): void {

    if (this.destroyed) {
      return;
    }

    this.readState();

    this.subject.next(event);

  }


  // ========================================
  // VISIBILITY CHANGE
  // ========================================

  private readonly onVisibility = (): void => {

    this.emit(

      document.visibilityState === 'visible'
        ? 'visible'
        : 'hidden'

    );

  };


  // ========================================
  // NETWORK RESTORED
  // ========================================

  private readonly onOnline = (): void => {

    this.emit('online');

  };


  // ========================================
  // NETWORK DISCONNECTED
  // ========================================

  private readonly onOffline = (): void => {

    this.emit('offline');

  };


  // ========================================
  // WINDOW FOCUS
  // ========================================

  private readonly onFocus = (): void => {

    this.emit('focus');

  };


  // ========================================
  // BROWSER CACHE RESTORATION
  // ========================================

  private readonly onPageShow = (
    event: PageTransitionEvent
  ): void => {

    if (event.persisted) {

      this.emit('pageshow');

    }

  };


  // ========================================
  // CLEAN UP BROWSER LISTENERS
  // ========================================

  ngOnDestroy(): void {

    if (this.destroyed) {
      return;
    }

    this.destroyed = true;

    if (this.initialized) {

      document.removeEventListener(
        'visibilitychange',
        this.onVisibility
      );

      window.removeEventListener(
        'online',
        this.onOnline
      );

      window.removeEventListener(
        'offline',
        this.onOffline
      );

      window.removeEventListener(
        'focus',
        this.onFocus
      );

      window.removeEventListener(
        'pageshow',
        this.onPageShow
      );

    }

    this.subject.complete();

  }

}