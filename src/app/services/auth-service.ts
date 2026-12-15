import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, tap, throwIfEmpty } from 'rxjs';
import { Role, roleEnum } from '../types/role';
import { api_service } from './base-url';

const STORAGE_KEYS = {
  token: 'token',
  role: 'role',
} as const;

interface LoginResponse {
  token?: string;
  accessToken?: string;
  access_token?: string;
  role?: Role;
  user?: { role?: Role };
}

interface Session {
  token: string;
  role: Role;
}

function isRole(value: unknown): value is Role {
  return (
    value === roleEnum.DIRECTOR ||
    value === roleEnum.TEACHER ||
    value === roleEnum.RESPONSIBLE
  );
}

function readStoredRole(): Role | null {
  const value = sessionStorage.getItem(STORAGE_KEYS.role);
  return isRole(value) ? value : null;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = api_service;

  private readonly _role = signal<Role | null>(readStoredRole());
  readonly role = this._role.asReadonly();
  readonly isLoggedIn = computed(() => this._role() !== null);

  login(email: string, password: string): Observable<Session> {
    return this.http
      .post<LoginResponse>(`${this.apiUrl}/auth/login`, { email, password })
      .pipe(
        throwIfEmpty(() => new Error('Resposta de login vazia')),
        map((response) => this.parseCredentials(response)),
        tap((session) => this.storeSession(session)),
      );
  }

  logout(): void {
    this.clearSession();
  }

  private parseCredentials(response: LoginResponse): Session {
    const token = response.token || response.accessToken || response.access_token;
    const role = response.role ?? response.user?.role;

    if (!token || !isRole(role)) {
      throw new Error('Resposta de login inválida');
    }

    return { token, role };
  }

  private storeSession(session: Session): void {
    sessionStorage.setItem(STORAGE_KEYS.token, session.token);
    sessionStorage.setItem(STORAGE_KEYS.role, session.role);
    this._role.set(session.role);
  }

  private clearSession(): void {
    sessionStorage.removeItem(STORAGE_KEYS.token);
    sessionStorage.removeItem(STORAGE_KEYS.role);
    this._role.set(null);
  }
}
