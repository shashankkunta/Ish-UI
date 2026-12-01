import type {
  SessionExpirationReason
} from './auth.models';


export const AUTH_CHANNEL_NAME =
  'mentora-ai-auth';

export const AUTH_STORAGE_EVENT_KEY =
  'mentora-ai-auth-event';

export const AUTH_REFRESH_LOCK_NAME =
  'mentora-ai-auth-refresh';

export const AUTH_PROTOCOL_VERSION = 1;


export const AUTH_REFRESH_CONFIG = {

  refreshBufferMs: 60_000,

  minimumDelayMs: 1_000,

  initialRetryDelayMs: 5_000,

  maximumRetryDelayMs: 30_000,

  maximumRetryAttempts: 3

} as const;



export type AuthCrossTabEventType =
  | 'SESSION_ESTABLISHED'
  | 'SESSION_REFRESHED'
  | 'SESSION_LOGGED_OUT'
  | 'SESSION_EXPIRED'
  | 'SESSION_ACTIVITY_UPDATED';


// ==========================================
// BASE CROSS-TAB EVENT
// ==========================================

export interface AuthCrossTabEventBase {

  version: typeof AUTH_PROTOCOL_VERSION;

  eventId: string;

  sourceTabId: string;

  timestamp: number;

}


// ==========================================
// SESSION ESTABLISHED
// ==========================================

export interface AuthSessionEstablishedEvent
  extends AuthCrossTabEventBase {

  type: 'SESSION_ESTABLISHED';

}


// ==========================================
// SESSION REFRESHED
// ==========================================

export interface AuthSessionRefreshedEvent
  extends AuthCrossTabEventBase {

  type: 'SESSION_REFRESHED';

}


// ==========================================
// SESSION LOGGED OUT
// ==========================================

export interface AuthSessionLoggedOutEvent
  extends AuthCrossTabEventBase {

  type: 'SESSION_LOGGED_OUT';

}


// ==========================================
// SESSION EXPIRED
// ==========================================

export interface AuthSessionExpiredEvent
  extends AuthCrossTabEventBase {

  type: 'SESSION_EXPIRED';

  reason: SessionExpirationReason;

}


// ==========================================
// SESSION ACTIVITY UPDATED
// ==========================================

export interface AuthSessionActivityUpdatedEvent
  extends AuthCrossTabEventBase {

  type: 'SESSION_ACTIVITY_UPDATED';

}


// ==========================================
// CROSS-TAB EVENT UNION
// ==========================================

export type AuthCrossTabEvent =
  | AuthSessionEstablishedEvent
  | AuthSessionRefreshedEvent
  | AuthSessionLoggedOutEvent
  | AuthSessionExpiredEvent
  | AuthSessionActivityUpdatedEvent;


// ==========================================
// CROSS-TAB EVENT PAYLOAD
// ==========================================

export type AuthCrossTabEventPayload =
  | {
      type: 'SESSION_ESTABLISHED';
    }
  | {
      type: 'SESSION_REFRESHED';
    }
  | {
      type: 'SESSION_LOGGED_OUT';
    }
  | {
      type: 'SESSION_EXPIRED';
      reason: SessionExpirationReason;
    }
  | {
      type: 'SESSION_ACTIVITY_UPDATED';
    };


// ==========================================
// CROSS-TAB TRANSPORT
// ==========================================

export type AuthCrossTabTransport =
  | 'broadcast-channel'
  | 'storage-event'
  | 'unavailable';


// ==========================================
// REFRESH TRIGGER
// ==========================================

export type AuthRefreshTrigger =
  | 'proactive'
  | 'unauthorized'
  | 'session-initialization'
  | 'visibility-change'
  | 'network-recovery';


// ==========================================
// REFRESH SCHEDULER STATUS
// ==========================================

export type AuthRefreshSchedulerStatus =
  | 'stopped'
  | 'scheduled'
  | 'refreshing'
  | 'retry-wait'
  | 'paused';


// ==========================================
// REFRESH SCHEDULER STATE
// ==========================================

export interface AuthRefreshSchedulerState {

  status: AuthRefreshSchedulerStatus;

  nextRefreshAt: number | null;

  retryAttempt: number;

}


// ==========================================
// SESSION DEADLINES
// ==========================================

export interface AuthSessionDeadlines {

  accessTokenExpiresAt: number;

  idleExpiresAt: number;

  expiresAt: number;

}


// ==========================================
// REFRESH LOCK STRATEGY
// ==========================================

export type AuthRefreshLockStrategy =
  | 'web-locks'
  | 'uncoordinated';


// ==========================================
// COORDINATED REFRESH OUTCOME
// ==========================================

export type AuthCoordinatedRefreshOutcome =
  | 'refreshed'
  | 'already-refreshed'
  | 'session-expired'
  | 'temporarily-unavailable'
  | 'cancelled';


// ==========================================
// COORDINATED REFRESH RESULT
// ==========================================

export interface AuthCoordinatedRefreshResult {

  outcome: AuthCoordinatedRefreshOutcome;

  trigger: AuthRefreshTrigger;

}