import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, tap, throwIfEmpty } from 'rxjs';
import { Role, roleEnum } from '../types/role';
import { api_service } from './base-url';
import { Session, clearSession, loadSession, saveSession } from './session-storage';
import { ClearCachesService } from './clear-caches';

interface LoginResponse {
  token?: string;
  accessToken?: string;
  access_token?: string;
  role?: Role;
  user?: { role?: Role };
}

function isRole(value: unknown): value is Role {
  return (
    value === roleEnum.DIRECTOR ||
    value === roleEnum.TEACHER ||
    value === roleEnum.RESPONSIBLE
  );
}

/** Token válido: string não vazia e sem espaços em branco. */
function isValidToken(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = api_service;
  private readonly clearCaches = inject(ClearCachesService);

  /** Sessão única (token + role). Null quando não autenticado. */
  private readonly _session = signal<Session | null>(loadSession());
  readonly session = this._session.asReadonly();

  readonly role = computed(() => this._session()?.role ?? null);

  /** Autenticado somente quando há token e role válidos. */
  readonly isLoggedIn = computed(() => this._session() !== null);

  login(email: string, password: string): Observable<Session> {
    return this.http
      .post<LoginResponse>(`${this.apiUrl}/auth/login`, { email, password })
      .pipe(
        throwIfEmpty(() => new Error('Resposta de login vazia')),
        map((response) => this.parseCredentials(response)),
        tap((session) => this.startSession(session)),
      );
  }

  /** Encerra a sessão e invalida os caches do domínio anterior. */
  logout(): void {
    this.endSession();
    this.clearCaches.clear();
  }

  private parseCredentials(response: LoginResponse): Session {
    const token = response.token || response.accessToken || response.access_token;
    const role = response.role ?? response.user?.role;

    if (!isValidToken(token) || !isRole(role)) {
      throw new Error('Resposta de login inválida');
    }

    return { token, role };
  }

  /** Instala uma nova sessão, invalidando caches e sinais da sessão anterior. */
  private startSession(session: Session): void {
    const previous = this._session();

    if (previous && previous.token !== session.token) {
      // Troca de usuário: descarta caches/domínio da sessão anterior.
      this.endSession();
      this.clearCaches.clear();
    }

    saveSession(session);
    this._session.set(session);
  }

  private endSession(): void {
    clearSession();
    this._session.set(null);
  }
}
