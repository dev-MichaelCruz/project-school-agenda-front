import { Component, inject, signal, DestroyRef } from '@angular/core';

import { CommonModule } from '@angular/common';

import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { Router } from '@angular/router';
import { AuthService } from '../../../services/auth.service';
import { homeRouteForRole } from '../../../routing/role-redirect';
import { AccessibleControl } from '../../../directives/accessible-control';
import { AccessibleForm } from '../../../directives/accessible-form';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, AccessibleControl, AccessibleForm],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  private fb = inject(FormBuilder);
  private router = inject(Router);
  private auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  error = signal('');
  passwordVisible = signal(false);

  /** Bloqueia envios duplicados enquanto a requisição de login está pendente. */
  readonly enviando = signal(false);

  form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  onSubmit(): void {
    if (this.form.invalid || this.enviando()) {
      this.form.markAllAsTouched();
      return;
    }

    this.enviando.set(true);

    const { email, password } = this.form.getRawValue();

    this.auth.login(email, password)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (session) => {
          this.enviando.set(false);
          this.router.navigate([homeRouteForRole(session.role)]);
        },
        error: () => {
          this.enviando.set(false);
          this.error.set('Email ou senha inválidos');
        },
      });
  }
}
