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

import {
  AUTH_CHANNEL_NAME,
  AUTH_STORAGE_EVENT_KEY,
  AUTH_PROTOCOL_VERSION,
  AuthCrossTabEvent,
  AuthCrossTabEventPayload,
  AuthCrossTabTransport
} from '../models/auth-coordination.models';


// ==========================================
// CROSS-TAB COMMUNICATION SERVICE
// ==========================================

@Injectable({
  providedIn: 'root'
})
export class AuthCrossTab implements OnDestroy {

  private readonly platformId =
    inject(PLATFORM_ID);

  private readonly isBrowser =
    isPlatformBrowser(this.platformId);


  // ========================================
  // CONFIGURATION
  // ========================================

  private readonly maximumEventAgeMs =
    120_000;

  private readonly maximumFutureSkewMs =
    30_000;

  private readonly maximumProcessedEvents =
    500;


  // ========================================
  // BROWSER TAB IDENTIFICATION
  // ========================================

  readonly tabId = this.createUniqueId();


  // ========================================
  // INTERNAL STATE
  // ========================================

  private channel: BroadcastChannel | null =
    null;

  private initialized = false;

  private destroyed = false;

  private storageAvailable = false;

  private storageListenerRegistered = false;


  // ========================================
  // TRANSPORT STATE
  // ========================================

  private readonly transportState =
    signal<AuthCrossTabTransport>(
      'unavailable'
    );

  readonly transport =
    this.transportState.asReadonly();


  // ========================================
  // INCOMING EVENTS
  // ========================================

  private readonly eventSubject =
    new Subject<AuthCrossTabEvent>();

  readonly events$ =
    this.eventSubject.asObservable();


  // ========================================
  // DUPLICATE EVENT PROTECTION
  // ========================================

  private readonly processedEvents =
    new Map<string, number>();


  // ========================================
  // INITIALIZE COMMUNICATION
  // ========================================

  initialize(): void {

    if (
      !this.isBrowser ||
      this.initialized ||
      this.destroyed
    ) {
      return;
    }

    this.initialized = true;

    this.storageAvailable =
      this.checkStorageAvailability();

    // Register the storage listener even when
    // BroadcastChannel is available.
    // Another tab may require storage fallback.

    this.initializeStorageListener();

    this.initializeBroadcastChannel();

    this.updateTransportState();

  }


  // ========================================
  // INITIALIZE BROADCAST CHANNEL
  // ========================================

  private initializeBroadcastChannel(): void {

    if (
      typeof BroadcastChannel === 'undefined'
    ) {
      return;
    }

    try {

      this.channel = new BroadcastChannel(
        AUTH_CHANNEL_NAME
      );

      this.channel.addEventListener(
        'message',
        this.onBroadcastMessage
      );

      this.channel.addEventListener(
        'messageerror',
        this.onBroadcastMessageError
      );

    } catch {

      this.closeBroadcastChannel();

    }

  }


  // ========================================
  // INITIALIZE STORAGE EVENT LISTENER
  // ========================================

  private initializeStorageListener(): void {

    if (this.storageListenerRegistered) {
      return;
    }

    try {

      window.addEventListener(
        'storage',
        this.onStorageEvent
      );

      this.storageListenerRegistered = true;

    } catch {

      this.storageListenerRegistered = false;

    }

  }


  // ========================================
  // PUBLISH AUTHENTICATION EVENT
  // ========================================

  publish(
    payload: AuthCrossTabEventPayload
  ): boolean {

    if (
      !this.isBrowser ||
      this.destroyed
    ) {
      return false;
    }

    if (!this.initialized) {

      this.initialize();

    }

    const event: AuthCrossTabEvent = {

      ...payload,

      version: AUTH_PROTOCOL_VERSION,

      eventId: this.createUniqueId(),

      sourceTabId: this.tabId,

      timestamp: Date.now()

    };

    if (!this.isValidEvent(event)) {
      return false;
    }

    this.rememberEvent(event.eventId);

    let broadcastSent = false;

    let storageSent = false;


    // ======================================
    // PRIMARY TRANSPORT
    // ======================================

    if (this.channel) {

      try {

        this.channel.postMessage(event);

        broadcastSent = true;

      } catch {

        this.closeBroadcastChannel();

      }

    }


    // ======================================
    // STORAGE TRANSPORT
    // ======================================

    // Publish through storage as well so tabs
    // using the fallback can receive the event.
    // Duplicate messages are filtered by eventId.

    if (this.storageAvailable) {

      storageSent =
        this.publishStorageEvent(event);

    }

    this.updateTransportState();

    return broadcastSent || storageSent;

  }


  // ========================================
  // PUBLISH STORAGE EVENT
  // ========================================

  private publishStorageEvent(
    event: AuthCrossTabEvent
  ): boolean {

    try {

      window.localStorage.setItem(
        AUTH_STORAGE_EVENT_KEY,
        JSON.stringify(event)
      );

    } catch {

      this.storageAvailable = false;

      return false;

    }

    // The storage key is used only as a
    // notification mechanism, not as a
    // persistent authentication state store.

    try {

      window.localStorage.removeItem(
        AUTH_STORAGE_EVENT_KEY
      );

    } catch {

      // The notification was already published.
      // Cleanup failure does not undo delivery.

    }

    return true;

  }


  // ========================================
  // RECEIVE BROADCAST MESSAGE
  // ========================================

  private readonly onBroadcastMessage = (
    message: MessageEvent<unknown>
  ): void => {

    this.processIncomingEvent(
      message.data
    );

  };


  // ========================================
  // BROADCAST MESSAGE ERROR
  // ========================================

  private readonly onBroadcastMessageError =
    (): void => {

      // An unreadable message is ignored.
      // Do not change authentication state.

    };


  // ========================================
  // RECEIVE STORAGE EVENT
  // ========================================

  private readonly onStorageEvent = (
    event: StorageEvent
  ): void => {

    if (
      event.key !== AUTH_STORAGE_EVENT_KEY ||
      event.newValue === null
    ) {
      return;
    }

    try {

      if (
        event.storageArea !==
        window.localStorage
      ) {
        return;
      }

      const parsed: unknown =
        JSON.parse(event.newValue);

      this.processIncomingEvent(parsed);

    } catch {

      // Ignore malformed or inaccessible
      // storage notifications.

    }

  };


  // ========================================
  // PROCESS INCOMING AUTHENTICATION EVENT
  // ========================================

  private processIncomingEvent(
    value: unknown
  ): void {

    if (
      this.destroyed ||
      !this.isValidEvent(value)
    ) {
      return;
    }

    // Ignore messages originating from
    // the current browser tab.

    if (value.sourceTabId === this.tabId) {
      return;
    }

    // Reject old or implausibly future-dated
    // notifications.

    if (!this.isEventFresh(value.timestamp)) {
      return;
    }

    // Remove expired duplicate records.

    this.pruneProcessedEvents();

    // Ignore events already received through
    // another communication transport.

    if (
      this.processedEvents.has(value.eventId)
    ) {
      return;
    }

    this.rememberEvent(value.eventId);

    // Forward the notification to subscribers.
    // The Auth service will validate the actual
    // session with the backend.

    this.eventSubject.next(value);

  }


  // ========================================
  // VALIDATE CROSS-TAB EVENT
  // ========================================

  private isValidEvent(
    value: unknown
  ): value is AuthCrossTabEvent {

    if (
      typeof value !== 'object' ||
      value === null ||
      Array.isArray(value)
    ) {
      return false;
    }

    const event =
      value as Record<string, unknown>;

    if (
      event['version'] !==
      AUTH_PROTOCOL_VERSION
    ) {
      return false;
    }

    if (
      !this.isValidIdentifier(event['eventId']) ||
      !this.isValidIdentifier(event['sourceTabId'])
    ) {
      return false;
    }

    const timestamp = event['timestamp'];

    if (
      typeof timestamp !== 'number' ||
      !Number.isSafeInteger(timestamp) ||
      timestamp <= 0
    ) {
      return false;
    }

    const allowedKeys = new Set([

      'version',

      'eventId',

      'sourceTabId',

      'timestamp',

      'type'

    ]);

    if (event['type'] === 'SESSION_EXPIRED') {

      allowedKeys.add('reason');

    }

    // Reject unexpected fields to keep the
    // communication protocol restricted to
    // authentication notification metadata.

    if (
      Object.keys(event).some(
        key => !allowedKeys.has(key)
      )
    ) {
      return false;
    }

    switch (event['type']) {

      case 'SESSION_ESTABLISHED':

      case 'SESSION_REFRESHED':

      case 'SESSION_LOGGED_OUT':

      case 'SESSION_ACTIVITY_UPDATED':

        return true;


      case 'SESSION_EXPIRED':

        return this.isValidExpirationReason(
          event['reason']
        );


      default:

        return false;

    }

  }


  // ========================================
  // VALIDATE EVENT IDENTIFIER
  // ========================================

  private isValidIdentifier(
    value: unknown
  ): value is string {

    return (

      typeof value === 'string' &&

      value.length > 0 &&

      value.length <= 128 &&

      /^[a-zA-Z0-9_-]+$/.test(value)

    );

  }


  // ========================================
  // VALIDATE SESSION EXPIRATION REASON
  // ========================================

  private isValidExpirationReason(
    value: unknown
  ): boolean {

    return (

      value === 'session-expired' ||

      value === 'idle-timeout' ||

      value === 'absolute-timeout' ||

      value === 'security-change'

    );

  }


  // ========================================
  // CHECK EVENT FRESHNESS
  // ========================================

  private isEventFresh(
    timestamp: number
  ): boolean {

    const now = Date.now();

    const age = now - timestamp;

    return (

      age <= this.maximumEventAgeMs &&

      age >= -this.maximumFutureSkewMs

    );

  }


  // ========================================
  // REMEMBER PROCESSED EVENT
  // ========================================

  private rememberEvent(
    eventId: string
  ): void {

    this.pruneProcessedEvents();

    this.processedEvents.set(
      eventId,
      Date.now()
    );

    while (
      this.processedEvents.size >
      this.maximumProcessedEvents
    ) {

      const oldestEvent =
        this.processedEvents.keys().next();

      if (oldestEvent.done) {
        break;
      }

      this.processedEvents.delete(
        oldestEvent.value
      );

    }

  }


  // ========================================
  // REMOVE EXPIRED EVENT RECORDS
  // ========================================

  private pruneProcessedEvents(): void {

    const now = Date.now();

    for (
      const [eventId, processedAt]
      of this.processedEvents
    ) {

      if (
        now - processedAt >
        this.maximumEventAgeMs +
        this.maximumFutureSkewMs
      ) {

        this.processedEvents.delete(
          eventId
        );

      }

    }

  }


  // ========================================
  // CHECK LOCAL STORAGE AVAILABILITY
  // ========================================

  private checkStorageAvailability():
    boolean {

    if (!this.isBrowser) {
      return false;
    }

    const testKey =
      `${AUTH_STORAGE_EVENT_KEY}-test-${this.tabId}`;

    try {

      window.localStorage.setItem(
        testKey,
        '1'
      );

      window.localStorage.removeItem(
        testKey
      );

      return true;

    } catch {

      return false;

    }

  }


  // ========================================
  // UPDATE TRANSPORT STATE
  // ========================================

  private updateTransportState(): void {

    if (this.channel) {

      this.transportState.set(
        'broadcast-channel'
      );

      return;

    }

    if (this.storageAvailable) {

      this.transportState.set(
        'storage-event'
      );

      return;

    }

    this.transportState.set(
      'unavailable'
    );

  }


  // ========================================
  // GENERATE UNIQUE IDENTIFIER
  // ========================================

  private createUniqueId(): string {

    if (
      typeof globalThis.crypto !== 'undefined'
    ) {

      if (
        typeof globalThis.crypto.randomUUID ===
        'function'
      ) {

        return globalThis.crypto.randomUUID();

      }

      if (
        typeof globalThis.crypto.getRandomValues ===
        'function'
      ) {

        const bytes = new Uint8Array(16);

        globalThis.crypto.getRandomValues(
          bytes
        );

        return Array.from(bytes)

          .map(byte =>
            byte.toString(16).padStart(2, '0')
          )

          .join('');

      }

    }

    // Non-security identifier fallback.
    // These IDs are not authentication tokens.

    return (

      `${Date.now().toString(36)}-` +

      Math.random()
        .toString(36)
        .slice(2)

    );

  }


  // ========================================
  // CLOSE BROADCAST CHANNEL
  // ========================================

  private closeBroadcastChannel(): void {

    if (!this.channel) {
      return;
    }

    const channel = this.channel;

    this.channel = null;

    try {

      channel.removeEventListener(
        'message',
        this.onBroadcastMessage
      );

      channel.removeEventListener(
        'messageerror',
        this.onBroadcastMessageError
      );

      channel.close();

    } catch {

      // Ignore browser resource cleanup errors.

    }

  }


  // ========================================
  // DESTROY SERVICE
  // ========================================

  ngOnDestroy(): void {

    if (this.destroyed) {
      return;
    }

    this.destroyed = true;

    this.closeBroadcastChannel();

    if (
      this.isBrowser &&
      this.storageListenerRegistered
    ) {

      window.removeEventListener(
        'storage',
        this.onStorageEvent
      );

      this.storageListenerRegistered = false;

    }

    this.processedEvents.clear();

    this.storageAvailable = false;

    this.transportState.set(
      'unavailable'
    );

    this.eventSubject.complete();

  }

}