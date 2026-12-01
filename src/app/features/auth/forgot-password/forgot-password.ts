
import {
  Component,
  DestroyRef,
  inject,
  signal
} from '@angular/core';

import {
  FormsModule,
  NgForm
} from '@angular/forms';

import {
  RouterLink
} from '@angular/router';

import {
  HttpErrorResponse
} from '@angular/common/http';

import {
  takeUntilDestroyed
} from '@angular/core/rxjs-interop';

import {
  Auth
} from '../../../core/services/auth';

type RecoveryStep =
  'email' | 'verify' | 'reset' | 'success';

@Component({
  selector: 'app-forgot-password',
  imports: [FormsModule, RouterLink],
  templateUrl: './forgot-password.html',
  styleUrl: './forgot-password.scss'
})
export class ForgotPassword {

  private readonly auth = inject(Auth);
  private readonly destroyRef = inject(DestroyRef);

  email = '';
  code = '';
  newPassword = '';
  confirmPassword = '';

  private resetProof = '';

  readonly step = signal<RecoveryStep>('email');
  readonly loading = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  readonly showPassword = signal(false);
  readonly showConfirmPassword = signal(false);

  readonly passwordMinLength = 12;
  readonly passwordMaxLength = 128;

  sendCode(form: NgForm): void {

    if (this.loading()) {
      return;
    }

    if (form.invalid) {
      form.control.markAllAsTouched();
      return;
    }

    this.errorMessage.set('');
    this.successMessage.set('');
    this.loading.set(true);

    this.auth.forgotPassword(this.email)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {

          this.loading.set(false);

          this.email = this.email.trim().toLowerCase();
          this.code = '';
          this.resetProof = '';

          this.successMessage.set(response.message);
          this.step.set('verify');
        },
        error: error => {
          this.loading.set(false);
          this.handleError(error);
        }
      });
  }

  verifyCode(form: NgForm): void {

    if (this.loading()) {
      return;
    }

    if (
      form.invalid ||
      !/^[0-9]{6}$/.test(this.code)
    ) {
      form.control.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    this.auth.verifyResetCode(
      this.email,
      this.code
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {

          this.loading.set(false);

          if (!response.verified || !response.resetProof) {
            this.errorMessage.set(
              'Invalid or expired verification code.'
            );
            return;
          }

          this.resetProof = response.resetProof;
          this.code = '';

          this.step.set('reset');
        },
        error: error => {
          this.loading.set(false);
          this.handleError(error);
        }
      });
  }

  resendCode(): void {

    if (this.loading()) {
      return;
    }

    this.loading.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    this.auth.forgotPassword(this.email)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {

          this.loading.set(false);
          this.code = '';

          this.successMessage.set(response.message);
        },
        error: error => {
          this.loading.set(false);
          this.handleError(error);
        }
      });
  }

  submitNewPassword(form: NgForm): void {

    if (this.loading()) {
      return;
    }

    if (form.invalid) {
      form.control.markAllAsTouched();
      return;
    }

    if (this.newPassword !== this.confirmPassword) {
      this.errorMessage.set(
        'Passwords do not match.'
      );
      return;
    }

    if (!this.resetProof) {
      this.errorMessage.set(
        'Your verification session has expired. ' +
        'Please request a new code.'
      );
      return;
    }

    this.loading.set(true);
    this.errorMessage.set('');

    this.auth.resetPassword(
      this.resetProof,
      this.newPassword
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {

          this.loading.set(false);

          this.resetProof = '';
          this.code = '';
          this.newPassword = '';
          this.confirmPassword = '';

          this.successMessage.set(response.message);
          this.step.set('success');
        },
        error: error => {
          this.loading.set(false);
          this.handleError(error);
        }
      });
  }

  changeEmail(): void {

    if (this.loading()) {
      return;
    }

    this.code = '';
    this.resetProof = '';
    this.newPassword = '';
    this.confirmPassword = '';

    this.errorMessage.set('');
    this.successMessage.set('');

    this.step.set('email');
  }

  restart(): void {

    if (this.loading()) {
      return;
    }

    this.email = '';
    this.changeEmail();
  }

  togglePassword(): void {
    this.showPassword.update(value => !value);
  }

  toggleConfirmPassword(): void {
    this.showConfirmPassword.update(value => !value);
  }

  private handleError(error: unknown): void {

    if (error instanceof HttpErrorResponse) {

      if (error.status === 0) {
        this.errorMessage.set(
          'Unable to connect to the server. ' +
          'Please try again later.'
        );
        return;
      }

      if (error.status === 429) {
        this.errorMessage.set(
          'Too many requests. Please wait and try again.'
        );
        return;
      }

      if (error.status >= 500) {
        this.errorMessage.set(
          'Something went wrong on our server. ' +
          'Please try again later.'
        );
        return;
      }

      if (error.status === 400) {
        this.errorMessage.set(
          this.step() === 'verify'
            ? 'Invalid or expired verification code.'
            : 'Unable to reset your password. ' +
              'Check your details and try again.'
        );
        return;
      }
    }

    this.errorMessage.set(
      'Unable to complete your request. Please try again.'
    );
  }
}
