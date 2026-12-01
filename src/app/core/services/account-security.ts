import { environment } from '../../../environments/environment';

import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface AccountSecurityResponse {
  passwordConfigured: boolean;
  googleConnected: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class AccountSecurityService {

  private readonly http = inject(HttpClient);

  private readonly apiUrl =
    `${environment.apiUrl}/account/security`;

  getSecurity(): Observable<AccountSecurityResponse> {
    return this.http.get<AccountSecurityResponse>(
      this.apiUrl
    );
  }

  changePassword(
    currentPassword: string,
    newPassword: string
  ): Observable<AccountSecurityResponse> {
    return this.http.put<AccountSecurityResponse>(
      `${this.apiUrl}/password`,
      { currentPassword, newPassword }
    );
  }


startGoogleVerification(): Observable<{
  authorizationUrl: string;
}> {
  return this.http.post<{
    authorizationUrl: string;
  }>(
    `${this.apiUrl}/google/start`,
    {}
  );
}

setPassword(
  verificationProof: string,
  newPassword: string
): Observable<AccountSecurityResponse> {
  return this.http.post<AccountSecurityResponse>(
    `${this.apiUrl}/password`,
    {
      verificationProof,
      newPassword
    }
  );
}

}
