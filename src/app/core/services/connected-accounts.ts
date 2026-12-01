import { environment } from '../../../environments/environment';

import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface ConnectedAccountsResponse {
  passwordConnected: boolean;
  googleConnected: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class ConnectedAccountsService {

  private readonly http = inject(HttpClient);

  private readonly apiUrl =
    `${environment.apiUrl}/account/connections`;

  getConnections(): Observable<ConnectedAccountsResponse> {
    return this.http.get<ConnectedAccountsResponse>(
      this.apiUrl
    );
  }

  connectGoogle(
    credential: string
  ): Observable<ConnectedAccountsResponse> {
    return this.http.post<ConnectedAccountsResponse>(
      `${this.apiUrl}/google`,
      { credential }
    );
  }

  disconnectGoogle(): Observable<ConnectedAccountsResponse> {
    return this.http.delete<ConnectedAccountsResponse>(
      `${this.apiUrl}/google`
    );
  }
}
