import {
  Injectable,
  OnDestroy,
  PLATFORM_ID,
  computed,
  inject,
  signal
} from '@angular/core';

import {
  DOCUMENT,
  isPlatformBrowser
} from '@angular/common';

import {
  Subject
} from 'rxjs';

import {
  AUTH_INACTIVITY_CONFIG,
  AuthActivityEvent,
  AuthActivityEventInput,
  AuthActivityTrackerState,
  AuthActivityTrackerStatus,
  AuthBrowserActivityType,
  AuthClassroomActivityType
} from '../models/auth-inactivity.models';


// ==========================================
// ACTIVITY TRACKING SERVICE
// ==========================================

@Injectable({
  providedIn: 'root'
})
export class AuthActivityTracker
  implements OnDestroy {

  private readonly platformId =
    inject(PLATFORM_ID);

  private readonly document =
    inject(DOCUMENT);

  private readonly isBrowser =
    isPlatformBrowser(this.platformId);

  private readonly config =
    AUTH_INACTIVITY_CONFIG;


  // ========================================
  // INTERNAL TRACKING STATE
  // ========================================

  private listenersRegistered = false;

  private destroyed = false;

  private lastEmittedAt: number | null = null;


  // ========================================
  // REACTIVE TRACKING STATE
  // ========================================

  private readonly trackerState =
    signal<AuthActivityTrackerState>({

      status: 'stopped',

      lastActivityAt: null

    });

  readonly state =
    this.trackerState.asReadonly();

  readonly status = computed(() =>

    this.state().status

  );

  readonly lastActivityAt = computed(() =>

    this.state().lastActivityAt

  );

  readonly isTracking = computed(() =>

    this.status() === 'tracking'

  );

  readonly isPaused = computed(() =>

    this.status() === 'paused'

  );


  // ========================================
  // ACTIVITY EVENT STREAM
  // ========================================

  private readonly activitySubject =
    new Subject<AuthActivityEvent>();

  readonly events$ =
    this.activitySubject.asObservable();


  // ========================================
  // START ACTIVITY TRACKING
  // ========================================

  start(): void {

    if (
      !this.isBrowser ||
      this.destroyed ||
      this.status() !== 'stopped'
    ) {

      return;

    }

    this.lastEmittedAt = null;

    this.registerListeners();

    this.trackerState.set({

      status: this.isDocumentVisible()
        ? 'tracking'
        : 'paused',

      lastActivityAt: null

    });

  }


  // ========================================
  // PAUSE ACTIVITY TRACKING
  // ========================================

  pause(): void {

    if (
      this.destroyed ||
      this.status() !== 'tracking'
    ) {

      return;

    }

    this.setStatus('paused');

  }


  // ========================================
  // RESUME ACTIVITY TRACKING
  // ========================================

  resume(): void {

    if (
      !this.isBrowser ||
      this.destroyed ||
      this.status() !== 'paused' ||
      !this.isDocumentVisible()
    ) {

      return;

    }

    this.setStatus('tracking');

  }


  // ========================================
  // STOP ACTIVITY TRACKING
  // ========================================

  stop(): void {

    this.removeListeners();

    this.lastEmittedAt = null;

    this.trackerState.set({

      status: 'stopped',

      lastActivityAt: null

    });

  }


  // ========================================
  // REGISTER EXPLICIT APPLICATION ACTIVITY
  // ========================================

  recordApplicationActivity(): boolean {

    return this.recordActivity({

      source: 'application',

      type: 'explicit-interaction'

    });

  }


  // ========================================
  // REGISTER EXPLICIT CLASSROOM ACTIVITY
  // ========================================

  recordClassroomActivity(
    type: AuthClassroomActivityType
  ): boolean {

    return this.recordActivity({

      source: 'classroom',

      type

    });

  }


  // ========================================
  // REGISTER CONTINUE SESSION ACTIVITY
  // ========================================

  recordContinueSessionActivity(): boolean {

    return this.recordActivity({

      source: 'session-warning',

      type: 'continue-session'

    });

  }


  // ========================================
  // REGISTER BROWSER LISTENERS
  // ========================================

  private registerListeners(): void {

    if (
      !this.isBrowser ||
      this.listenersRegistered
    ) {

      return;

    }


    // Prefer Pointer Events to avoid
    // duplicate mouse and touch events.

    const browserWindow =
      this.document.defaultView;

    if (
      browserWindow &&
      'PointerEvent' in browserWindow
    ) {

      this.document.addEventListener(

        'pointerdown',

        this.onPointerDown,

        {
          capture: true,
          passive: true
        }

      );

    } else {

      // Compatibility fallback.

      this.document.addEventListener(

        'mousedown',

        this.onMouseDown,

        {
          capture: true,
          passive: true
        }

      );

      this.document.addEventListener(

        'touchstart',

        this.onTouchStart,

        {
          capture: true,
          passive: true
        }

      );

    }


    // Keyboard interactions.

    this.document.addEventListener(

      'keydown',

      this.onKeyDown,

      {
        capture: true
      }

    );


    // User-initiated wheel interactions.

    this.document.addEventListener(

      'wheel',

      this.onWheel,

      {
        capture: true,
        passive: true
      }

    );

    this.listenersRegistered = true;

  }


  // ========================================
  // POINTER INTERACTION
  // ========================================

  private readonly onPointerDown = (
    event: PointerEvent
  ): void => {

    if (!event.isPrimary) {

      return;

    }

    const type: AuthBrowserActivityType =

      event.pointerType === 'touch'
        ? 'touch'
        : 'pointer-down';

    this.recordBrowserActivity(

      event,

      type

    );

  };


  // ========================================
  // MOUSE FALLBACK
  // ========================================

  private readonly onMouseDown = (
    event: MouseEvent
  ): void => {

    this.recordBrowserActivity(

      event,

      'pointer-down'

    );

  };


  // ========================================
  // TOUCH FALLBACK
  // ========================================

  private readonly onTouchStart = (
    event: TouchEvent
  ): void => {

    this.recordBrowserActivity(

      event,

      'touch'

    );

  };


  // ========================================
  // KEYBOARD INTERACTION
  // ========================================

  private readonly onKeyDown = (
    event: KeyboardEvent
  ): void => {

    // Ignore continuously held keys.

    if (event.repeat) {

      return;

    }


    // Ignore standalone modifier keys.

    const ignoredKeys = [

      'Shift',

      'Control',

      'Alt',

      'Meta',

      'CapsLock',

      'NumLock',

      'ScrollLock'

    ];

    if (ignoredKeys.includes(event.key)) {

      return;

    }

    this.recordBrowserActivity(

      event,

      'keyboard'

    );

  };


  // ========================================
  // USER-INITIATED SCROLLING
  // ========================================

  private readonly onWheel = (
    event: WheelEvent
  ): void => {

    if (
      event.deltaX === 0 &&
      event.deltaY === 0 &&
      event.deltaZ === 0
    ) {

      return;

    }

    this.recordBrowserActivity(

      event,

      'scroll'

    );

  };


  // ========================================
  // VALIDATE BROWSER ACTIVITY
  // ========================================

  private recordBrowserActivity(

    event: Event,

    type: AuthBrowserActivityType

  ): boolean {

    // Reject events dispatched through
    // JavaScript dispatchEvent().

    if (!event.isTrusted) {

      return false;

    }

    return this.recordActivity({

      source: 'browser',

      type

    });

  }


  // ========================================
  // CENTRAL ACTIVITY PROCESSING
  // ========================================

  private recordActivity(
    input: AuthActivityEventInput
  ): boolean {

    if (
      !this.isBrowser ||
      this.destroyed ||
      !this.isTracking() ||
      !this.isDocumentVisible()
    ) {

      return false;

    }

    const timestamp = Date.now();


    // Update local activity timestamp even
    // when event emission is throttled.

    this.trackerState.update(state => ({

      ...state,

      lastActivityAt: timestamp

    }));


    // An explicit Continue Session action
    // must not be suppressed by the
    // preceding pointer or keyboard event.

    const bypassThrottle =

      input.source === 'session-warning';


    // Apply shared activity throttling.

    if (
      !bypassThrottle &&
      this.lastEmittedAt !== null &&
      timestamp >= this.lastEmittedAt &&
      timestamp - this.lastEmittedAt <
        this.config.activityEventThrottleMs
    ) {

      return false;

    }


    const activity: AuthActivityEvent = {

      ...input,

      timestamp

    };

    this.lastEmittedAt = timestamp;

    this.activitySubject.next(activity);

    return true;

  }


  // ========================================
  // CHECK DOCUMENT VISIBILITY
  // ========================================

  private isDocumentVisible(): boolean {

    return (

      this.isBrowser &&

      this.document.visibilityState === 'visible'

    );

  }


  // ========================================
  // UPDATE TRACKING STATUS
  // ========================================

  private setStatus(
    status: AuthActivityTrackerStatus
  ): void {

    this.trackerState.update(state => ({

      ...state,

      status

    }));

  }


  // ========================================
  // REMOVE BROWSER LISTENERS
  // ========================================

  private removeListeners(): void {

    if (
      !this.isBrowser ||
      !this.listenersRegistered
    ) {

      return;

    }

    this.document.removeEventListener(

      'pointerdown',

      this.onPointerDown,

      true

    );

    this.document.removeEventListener(

      'mousedown',

      this.onMouseDown,

      true

    );

    this.document.removeEventListener(

      'touchstart',

      this.onTouchStart,

      true

    );

    this.document.removeEventListener(

      'keydown',

      this.onKeyDown,

      true

    );

    this.document.removeEventListener(

      'wheel',

      this.onWheel,

      true

    );

    this.listenersRegistered = false;

  }


  // ========================================
  // SERVICE CLEANUP
  // ========================================

  ngOnDestroy(): void {

    if (this.destroyed) {

      return;

    }

    this.destroyed = true;

    this.stop();

    this.activitySubject.complete();

  }

}