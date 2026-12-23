import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

/**
 * Notificações de eventos de sessão (ex.: 401 / sessão expirada) para que
 * a UI reaja sem que os services de domínio dependam de AuthService.
 */
@Injectable({ providedIn: 'root' })
export class SessionEvents {
  private readonly sessionExpired$ = new Subject<void>();

  /** Disparado quando a sessão é invalidada por resposta 401. */
  readonly expired$ = this.sessionExpired$.asObservable();

  emitExpired(): void {
    this.sessionExpired$.next();
  }
}