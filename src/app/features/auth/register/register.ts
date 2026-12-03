import { Component, inject, signal } from '@angular/core';

import { FormsModule, NgForm } from '@angular/forms';

import { Router, RouterLink } from '@angular/router';

import { HttpErrorResponse } from '@angular/common/http';

import { firstValueFrom } from 'rxjs';

import { Auth } from '../../../core/services/auth';

@Component({
  selector: 'app-register',
  imports: [FormsModule, RouterLink],
  templateUrl: './register.html',
  styleUrl: './register.scss',
})
export class Register {
  private readonly router = inject(Router);
  private readonly auth = inject(Auth);

  fullName = '';
  username = '';
  email = '';
  password = '';
  confirmPassword = '';
  code = '';
  readonly codeSent = signal(false);
  async sendCode(): Promise<void> {
    if (this.loading()) return;
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      await firstValueFrom(this.auth.requestRegistrationCode(this.email));
      this.codeSent.set(true);
      this.code = '';
    } catch (e) {
      this.errorMessage.set(
        e instanceof HttpErrorResponse && e.status === 429
          ? 'Please wait before requesting another code.'
          : 'Unable to send verification code. Check your email and try again.',
      );
    } finally {
      this.loading.set(false);
    }
  }

  readonly showPassword = signal(false);
  readonly showConfirmPassword = signal(false);
  readonly loading = signal(false);
  readonly errorMessage = signal('');

  togglePassword(): void {
    this.showPassword.update((value) => !value);
  }

  toggleConfirmPassword(): void {
    this.showConfirmPassword.update((value) => !value);
  }

  async onRegister(form: NgForm): Promise<void> {
    if (this.loading()) {
      return;
    }

    this.errorMessage.set('');

    if (form.invalid) {
      form.control.markAllAsTouched();
      return;
    }

    if (this.password !== this.confirmPassword) {
      this.errorMessage.set('Passwords do not match.');
      return;
    }

    if (this.password.length < 12) {
      this.errorMessage.set('Password must contain at least 12 characters.');
      return;
    }

    this.loading.set(true);

    try {
      // Call Spring Boot POST /api/auth/register
      const response = await firstValueFrom(
        this.auth.register(this.fullName, this.username, this.email, this.password, this.code),
      );

      console.log('Student registered successfully:', response.email);

      // Registration does not create a login session.
      // Send the student to the login page.
      const navigated = await this.router.navigate(['/login'], {
        queryParams: {
          registered: 'true',
        },
      });

      if (!navigated) {
        this.errorMessage.set('Account created, but unable to open login page.');
      }
    } catch (error: unknown) {
      if (error instanceof HttpErrorResponse) {
        switch (error.status) {
          case 400:
            this.errorMessage.set(
              'Check your details and verification code. The code may have expired.',
            );
            break;

          case 409:
            this.errorMessage.set('An account with this email already exists. Please log in.');
            break;

          case 0:
            this.errorMessage.set('Cannot connect to the server. Please try again.');
            break;

          default:
            this.errorMessage.set('Unable to create your account. Please try again.');
        }
      } else {
        this.errorMessage.set('Unable to create your account. Please try again.');
      }
    } finally {
      this.loading.set(false);
    }
  }
}
