import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import type { UserRole } from '@field-service/shared/api-models';
import { AuthService, errorMessage } from '@field-service/shared/data-access-api';
import { Alert, Button, Icon } from '@field-service/shared/ui-design-system';
import { APP_ROLE, AuthStore } from '@field-service/shared/util-auth';

const APP_NAMES: Record<UserRole, string> = {
  dispatcher: 'קונסולת הסדרן',
  technician: 'אפליקציית הטכנאי',
};

const WRONG_APP_MESSAGES: Record<UserRole, string> = {
  dispatcher: 'המשתמש הזה אינו סדרן. טכנאים נכנסים דרך אפליקציית הטכנאי.',
  technician: 'המשתמש הזה אינו טכנאי. סדרנים נכנסים דרך קונסולת הסדרן.',
};

/**
 * The sign-in screen of both apps. Only users with the role of the current app are let in.
 * עברית: מסך הכניסה של שתי האפליקציות. נכנסים רק משתמשים שהתפקיד שלהם מתאים לאפליקציה הנוכחית.
 */
@Component({
  selector: 'fs-login-page',
  imports: [ReactiveFormsModule, Alert, Button, Icon],
  templateUrl: './login-page.html',
  host: { class: 'block h-full' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginPage {
  private readonly authApi = inject(AuthService);
  private readonly authStore = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly appRole = inject(APP_ROLE);

  protected readonly appName = APP_NAMES[this.appRole];
  protected readonly error = signal<string | null>(null);
  protected readonly submitting = signal(false);

  protected readonly form = inject(NonNullableFormBuilder).group({
    username: ['', Validators.required],
    password: ['', Validators.required],
  });

  protected submit(): void {
    if (this.form.invalid || this.submitting()) return;

    this.error.set(null);
    this.submitting.set(true);

    this.authApi.login(this.form.getRawValue()).subscribe({
      next: (session) => {
        this.submitting.set(false);
        if (session.user.role !== this.appRole) {
          this.error.set(WRONG_APP_MESSAGES[this.appRole]);
          return;
        }
        this.authStore.signIn(session);
        void this.router.navigateByUrl('/');
      },
      error: (error: unknown) => {
        this.submitting.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }
}
