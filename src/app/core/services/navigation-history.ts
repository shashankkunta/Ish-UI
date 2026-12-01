import {
  Injectable,
  DestroyRef,
  inject,
  signal,
  computed
} from '@angular/core';

import {
  Router,
  NavigationStart,
  NavigationEnd,
  NavigationCancel,
  NavigationError,
  NavigationSkipped
} from '@angular/router';

import {
  takeUntilDestroyed
} from '@angular/core/rxjs-interop';

interface NavigationEntry {
  id: number;
  url: string;
}

interface PendingNavigation {
  id: number;
  restoredId: number | null;
  replaceUrl: boolean;
  skipLocationChange: boolean;
  goingBack: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class NavigationHistoryService {

  private readonly router = inject(Router);

  private readonly destroyRef = inject(DestroyRef);

  private readonly maxHistorySize = 100;

  private initialized = false;

  private backInProgress = false;

  private pendingNavigation: PendingNavigation | null = null;

  private readonly excludedPaths = new Set([
    '/login',
    '/register',
    '/forgot',
    '/forgot-password',
    '/reset-password'
  ]);

  // ==========================================
  // NAVIGATION STATE
  // ==========================================

  private readonly historyState =
    signal<NavigationEntry[]>([]);

  private readonly positionState =
    signal(-1);

  readonly history = computed(() =>
    this.historyState().map(entry => entry.url)
  );

  readonly currentUrl = computed(() =>
    this.historyState()[this.positionState()]?.url ?? null
  );

  readonly previousUrl = computed(() => {

    const position = this.positionState();

    if (position <= 0) {
      return null;
    }

    return this.historyState()[position - 1]?.url ?? null;

  });

  readonly canGoBack = computed(() =>
    this.previousUrl() !== null
  );

  // ==========================================
  // INITIALIZATION
  // ==========================================

  initialize(): void {

    if (this.initialized) {
      return;
    }

    this.initialized = true;

    this.router.events
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(event => {

        if (event instanceof NavigationStart) {

          const navigation = this.router.currentNavigation();

          this.pendingNavigation = {
            id: event.id,
            restoredId:
              event.restoredState?.navigationId ?? null,
            replaceUrl:
              navigation?.extras.replaceUrl ?? false,
            skipLocationChange:
              navigation?.extras.skipLocationChange ?? false,
            goingBack: this.backInProgress
          };

          return;
        }

        if (event instanceof NavigationEnd) {

          const pending = this.pendingNavigation;

          this.recordNavigation(
            event.id,
            event.urlAfterRedirects,
            pending?.id === event.id ? pending : null
          );

          this.pendingNavigation = null;

          return;
        }

        if (
          event instanceof NavigationCancel ||
          event instanceof NavigationError ||
          event instanceof NavigationSkipped
        ) {

          if (this.pendingNavigation?.id === event.id) {
            this.pendingNavigation = null;
          }

        }

      });

  }

  // ==========================================
  // RECORD SUCCESSFUL NAVIGATION
  // ==========================================

  private recordNavigation(
    id: number,
    url: string,
    pending: PendingNavigation | null
  ): void {

    if (!this.isAllowedUrl(url)) {
      this.clear();
      return;
    }

    const entries = [...this.historyState()];

    const position = this.positionState();

    // Browser back or forward.
    if (pending?.restoredId != null) {

      const restoredIndex = entries.findIndex(
        entry => entry.id === pending.restoredId
      );

      if (restoredIndex >= 0) {

        entries[restoredIndex] = { id, url };

        this.historyState.set(entries);

        this.positionState.set(restoredIndex);

        return;
      }

      // Unknown browser history entry.
      this.historyState.set([{ id, url }]);

      this.positionState.set(0);

      return;
    }

    // Application Back button.
    if (
      pending?.goingBack &&
      position > 0 &&
      entries[position - 1]?.url === url
    ) {

      const updated = entries.slice(0, position);

      updated[position - 1] = { id, url };

      this.historyState.set(updated);

      this.positionState.set(updated.length - 1);

      return;
    }

    // Ignore consecutive duplicate URLs.
    if (entries[position]?.url === url) {

      entries[position] = { id, url };

      this.historyState.set(entries);

      return;
    }

    // Replace the current logical history entry.
    if (
      (pending?.replaceUrl || pending?.skipLocationChange) &&
      position >= 0
    ) {

      const updated = entries.slice(0, position + 1);

      updated[position] = { id, url };

      this.historyState.set(updated);

      return;
    }

    // Normal forward navigation.
    const updated = entries.slice(0, position + 1);

    updated.push({ id, url });

    const bounded = updated.slice(-this.maxHistorySize);

    this.historyState.set(bounded);

    this.positionState.set(bounded.length - 1);

  }

  // ==========================================
  // APPLICATION BACK NAVIGATION
  // ==========================================

  async goBack(
    fallbackUrl = '/'
  ): Promise<boolean> {

    if (this.backInProgress) {
      return false;
    }

    const previous = this.previousUrl();

    const fallback = this.isAllowedUrl(fallbackUrl)
      ? fallbackUrl
      : '/';

    const destination =
      previous && this.isAllowedUrl(previous)
        ? previous
        : fallback;

    if (destination === this.router.url) {
      return false;
    }

    this.backInProgress = true;

    try {

      return await this.router.navigateByUrl(
        destination,
        {
          replaceUrl: true
        }
      );

    } finally {

      this.backInProgress = false;

    }

  }

  // ==========================================
  // INTERNAL URL VALIDATION
  // ==========================================

  private isAllowedUrl(url: string): boolean {

    if (
      !url ||
      !url.startsWith('/') ||
      url.startsWith('//') ||
      url.includes('\\') ||
      /[\u0000-\u001F\u007F]/.test(url)
    ) {
      return false;
    }

    try {

      const tree = this.router.parseUrl(url);

      const segments =
        tree.root.children['primary']?.segments ?? [];

      const path =
        '/' + segments.map(segment => segment.path).join('/');

      return !this.excludedPaths.has(path);

    } catch {

      return false;

    }

  }

  // ==========================================
  // CLEAR NAVIGATION HISTORY
  // ==========================================

  clear(): void {

    this.historyState.set([]);

    this.positionState.set(-1);

    this.pendingNavigation = null;

  }

}