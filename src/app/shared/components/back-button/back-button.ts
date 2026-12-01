import {
  Component,
  inject,
  input,
  signal
} from '@angular/core';

import {
  MatIconModule
} from '@angular/material/icon';

import {
  NavigationHistoryService
} from '../../../core/services/navigation-history';

@Component({
  selector: 'app-back-button',
  standalone: true,
  imports: [
    MatIconModule
  ],
  templateUrl: './back-button.html',
  styleUrl: './back-button.scss'
})
export class BackButton {

  private readonly navigationHistory =
    inject(NavigationHistoryService);

  readonly fallbackUrl = input('/');

  readonly label = input('Back');

  readonly icon = input('arrow_back');

  readonly disabled = input(false);

  readonly navigating = signal(false);

  readonly navigationError = signal(false);

  async goBack(): Promise<void> {

    if (this.disabled() || this.navigating()) {
      return;
    }

    this.navigating.set(true);

    this.navigationError.set(false);

    try {

      await this.navigationHistory.goBack(
        this.fallbackUrl()
      );

    } catch (error) {

      this.navigationError.set(true);

      console.error('Back navigation failed', error);

    } finally {

      this.navigating.set(false);

    }

  }

}