export interface AuthUser {
  id: number;
  fullName: string;
  username: string;
  email: string;
  role: string;
}


export interface AuthenticatedUserResponse {
  id: number;
  fullName: string;
  email: string;
  role: string;
}


export interface AuthSessionMetadataResponse {

  accessTokenExpiresAt: string;

  idleExpiresAt: string;

  expiresAt: string;

}


export interface AuthenticatedSessionResponse {

  authenticated: true;

  user: AuthenticatedUserResponse;

  session: AuthSessionMetadataResponse;

}



export interface UnauthenticatedSessionResponse {

  authenticated: false;

  user: null;

  session: null;

}



export type AuthSessionResponse =
  | AuthenticatedSessionResponse
  | UnauthenticatedSessionResponse;



export type AuthStatus =
  | 'initializing'
  | 'authenticated'
  | 'unauthenticated'
  | 'unavailable';



export interface AuthActivityResponse {

  idleExpiresAt: string;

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



export interface AuthSessionErrorResponse {
  code: string;
  message: string;
}



export type SessionExpirationReason =
  | 'session-expired'
  | 'idle-timeout'
  | 'absolute-timeout'
  | 'security-change';