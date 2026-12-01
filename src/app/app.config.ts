import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideEnvironmentInitializer,
  provideBrowserGlobalErrorListeners
} from '@angular/core';

import {
  provideRouter
} from '@angular/router';

import {
  provideHttpClient,
  withInterceptors,
  withXsrfConfiguration
} from '@angular/common/http';

import {
  provideMarkdown
} from 'ngx-markdown';

import {
  authInterceptor
} from './core/interceptors/auth.interceptor';

import {
  Auth
} from './core/services/auth';

import {
  NavigationHistoryService
} from './core/services/navigation-history';

import {
  routes
} from './app.routes';

export const appConfig: ApplicationConfig = {

  providers: [

    provideBrowserGlobalErrorListeners(),

    provideRouter(routes),

    // ==========================================
    // NAVIGATION HISTORY INITIALIZATION
    // ==========================================

    provideEnvironmentInitializer(() => {

      inject(NavigationHistoryService).initialize();

    }),

    // ==========================================
    // HTTP CLIENT AND SECURITY
    // ==========================================

    provideHttpClient(

      withXsrfConfiguration({

        cookieName: 'XSRF-TOKEN',

        headerName: 'X-XSRF-TOKEN'

      }),

      withInterceptors([

        authInterceptor

      ])

    ),

    // ==========================================
    // MARKDOWN RENDERING
    // ==========================================

    provideMarkdown(),

    // ==========================================
    // AUTHENTICATION INITIALIZATION
    // ==========================================

    provideAppInitializer(() => {

      const auth = inject(Auth);

      if (auth.cookieAuthenticationEnabled) {

        auth.initializeCrossTab();

        auth.initializeBrowserLifecycle();

      }

      return auth.initializeSession();

    })

  ]

};