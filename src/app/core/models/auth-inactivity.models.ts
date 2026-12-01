import type {
  SessionExpirationReason
} from './auth.models';


// ==========================================
// INACTIVITY CONFIGURATION CONTRACT
// ==========================================

export interface AuthInactivityConfig {

  readonly warningBeforeExpiryMs: number;

  readonly activityEventThrottleMs: number;

  readonly activityReportIntervalMs: number;

  readonly countdownIntervalMs: number;

  readonly activityRequestTimeoutMs: number;

  readonly initialRetryDelayMs: number;

  readonly maximumRetryDelayMs: number;

  readonly maximumRetryAttempts: number;

}


export const AUTH_INACTIVITY_CONFIG = {
warningBeforeExpiryMs: 120_000,
activityEventThrottleMs: 1_000,
activityReportIntervalMs: 60_000,
countdownIntervalMs: 1_000,
activityRequestTimeoutMs: 15_000,
initialRetryDelayMs: 5_000,
maximumRetryDelayMs: 30_000,
maximumRetryAttempts: 3,
} as const satisfies AuthInactivityConfig;



export type AuthActivitySource =

  | 'browser'

  | 'application'

  | 'classroom'

  | 'session-warning';


// ==========================================
// BROWSER ACTIVITY TYPES
// ==========================================

export type AuthBrowserActivityType =

  | 'pointer-down'

  | 'keyboard'

  | 'touch'

  | 'scroll';


// ==========================================
// APPLICATION ACTIVITY TYPES
// ==========================================

export type AuthApplicationActivityType =

  | 'explicit-interaction';


// ==========================================
// CLASSROOM ACTIVITY TYPES
// ==========================================

export type AuthClassroomActivityType =

  | 'lesson-start'

  | 'lesson-navigation'

  | 'question-submitted'

  | 'answer-submitted'

  | 'note-saved'

  | 'practice-interaction'

  | 'exam-interaction'

  | 'playback-interaction';


// ==========================================
// SESSION WARNING ACTIVITY TYPES
// ==========================================

export type AuthSessionWarningActivityType =

  | 'continue-session';


// ==========================================
// ACTIVITY EVENT BASE
// ==========================================

export interface AuthActivityEventBase {

  readonly timestamp: number;

}


// ==========================================
// BROWSER ACTIVITY EVENT
// ==========================================

export interface AuthBrowserActivityEvent
  extends AuthActivityEventBase {

  readonly source: 'browser';

  readonly type: AuthBrowserActivityType;

}


// ==========================================
// APPLICATION ACTIVITY EVENT
// ==========================================

export interface AuthApplicationActivityEvent
  extends AuthActivityEventBase {

  readonly source: 'application';

  readonly type: AuthApplicationActivityType;

}


// ==========================================
// CLASSROOM ACTIVITY EVENT
// ==========================================

export interface AuthClassroomActivityEvent
  extends AuthActivityEventBase {

  readonly source: 'classroom';

  readonly type: AuthClassroomActivityType;

}


// ==========================================
// SESSION WARNING ACTIVITY EVENT
// ==========================================

export interface AuthSessionWarningActivityEvent
  extends AuthActivityEventBase {

  readonly source: 'session-warning';

  readonly type: AuthSessionWarningActivityType;

}


// ==========================================
// UNIFIED ACTIVITY EVENT
// ==========================================

export type AuthActivityEvent =

  | AuthBrowserActivityEvent

  | AuthApplicationActivityEvent

  | AuthClassroomActivityEvent

  | AuthSessionWarningActivityEvent;


// ==========================================
// ACTIVITY EVENT INPUT
// ==========================================

export type AuthActivityEventInput =

  | Omit<AuthBrowserActivityEvent, 'timestamp'>

  | Omit<AuthApplicationActivityEvent, 'timestamp'>

  | Omit<AuthClassroomActivityEvent, 'timestamp'>

  | Omit<AuthSessionWarningActivityEvent, 'timestamp'>;


// ==========================================
// ACTIVITY TRACKER STATUS
// ==========================================

export type AuthActivityTrackerStatus =

  | 'stopped'

  | 'tracking'

  | 'paused';


// ==========================================
// ACTIVITY TRACKER STATE
// ==========================================

export interface AuthActivityTrackerState {

  readonly status: AuthActivityTrackerStatus;

  readonly lastActivityAt: number | null;

}


// ==========================================
// ACTIVITY REPORTER STATUS
// ==========================================

export type AuthActivityReporterStatus =

  | 'stopped'

  | 'idle'

  | 'scheduled'

  | 'reporting'

  | 'retry-wait'

  | 'paused';


// ==========================================
// ACTIVITY REPORTER STATE
// ==========================================

export interface AuthActivityReporterState {

  readonly status: AuthActivityReporterStatus;

  readonly lastReportedAt: number | null;

  readonly pendingActivityAt: number | null;

  readonly nextReportAt: number | null;

  readonly retryAttempt: number;

}


// ==========================================
// ACTIVITY REPORT OUTCOME
// ==========================================

export type AuthActivityReportOutcome =

  | 'reported'

  | 'session-expired'

  | 'temporarily-unavailable'

  | 'cancelled';


// ==========================================
// ACTIVITY REPORT RESULT
// ==========================================

export type AuthActivityReportResult =

  | {

      readonly outcome: 'reported';

      readonly idleExpiresAt: number;

    }

  | {

      readonly outcome:

        | 'session-expired'

        | 'temporarily-unavailable'

        | 'cancelled';

    };


// ==========================================
// INACTIVITY MONITOR STATUS
// ==========================================

export type AuthInactivityStatus =

  | 'stopped'

  | 'active'

  | 'warning'

  | 'extending'

  | 'validating'

  | 'expired'

  | 'unavailable';


// ==========================================
// SESSION DEADLINE TYPE
// ==========================================

export type AuthSessionDeadlineType =

  | 'idle'

  | 'absolute';


// ==========================================
// INACTIVITY EXPIRATION REASON
// ==========================================

export type AuthInactivityExpirationReason =

  Extract<

    SessionExpirationReason,

    'idle-timeout' | 'absolute-timeout'

  >;


// ==========================================
// INACTIVITY DEADLINES
// ==========================================

export interface AuthInactivityDeadlines {

  readonly idleExpiresAt: number;

  readonly expiresAt: number;

}


// ==========================================
// INACTIVITY WARNING
// ==========================================

export interface AuthInactivityWarning {

  readonly deadlineType: AuthSessionDeadlineType;

  readonly expiresAt: number;

  readonly remainingMs: number;

  readonly canExtendSession: boolean;

}


// ==========================================
// INACTIVITY MONITOR STATE
// ==========================================

export interface AuthInactivityState {

  readonly status: AuthInactivityStatus;

  readonly idleExpiresAt: number | null;

  readonly expiresAt: number | null;

  readonly effectiveExpiresAt: number | null;

  readonly remainingMs: number | null;

  readonly warning: AuthInactivityWarning | null;

  readonly expirationReason:
    AuthInactivityExpirationReason | null;

}


// ==========================================
// CONTINUE SESSION OUTCOME
// ==========================================

export type AuthContinueSessionOutcome =

  | 'extended'

  | 'absolute-limit-reached'

  | 'session-expired'

  | 'temporarily-unavailable'

  | 'cancelled';


// ==========================================
// CONTINUE SESSION RESULT
// ==========================================

export type AuthContinueSessionResult =

  | {

      readonly outcome: 'extended';

      readonly deadlines: AuthInactivityDeadlines;

    }

  | {

      readonly outcome:

        | 'absolute-limit-reached'

        | 'session-expired'

        | 'temporarily-unavailable'

        | 'cancelled';

    };