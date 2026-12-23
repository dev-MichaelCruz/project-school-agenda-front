import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { api_service } from '../base-url';
import { FamilyDTO, FamilyResponseDTO } from '../../models/family.dto';
import { currentSessionToken } from '../session-storage';
import { discardIfStaleSession } from '../current-session';

@Injectable({ providedIn: 'root' })
export class FamilyService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = api_service;

  /** Shared state via signals: the cache is synchronized between consumers. */
  private readonly _families = signal<readonly FamilyResponseDTO[]>([]);
  private readonly _familiesLoaded = signal(false);

  readonly families = this._families.asReadonly();
  readonly familiesLoaded = this._familiesLoaded.asReadonly();

  /** Registers a new family (responsible party + children). */
  create(familia: FamilyDTO): Observable<FamilyResponseDTO> {
    return this.http.post<FamilyResponseDTO>(`${this.baseUrl}/director/families`, familia);
  }

  /** Lists all families (director view). */
  list(): Observable<FamilyResponseDTO[]> {
    const originToken = currentSessionToken();
    return this.http.get<FamilyResponseDTO[]>(`${this.baseUrl}/director/families`).pipe(
      discardIfStaleSession(originToken),
      tap((families) => this.setFamilies(families ?? [])),
    );
  }

  /** Removes a family by the responsible party id. */
  remove(responsibleId: number): Observable<void> {
    const originToken = currentSessionToken();
    return this.http.delete<void>(`${this.baseUrl}/director/families/${responsibleId}`).pipe(
      discardIfStaleSession(originToken),
      tap(() =>
        this._families.update((lista) =>
          lista.filter((familia) => familia.responsibleId !== responsibleId),
        ),
      ),
    );
  }

  /** Invalida o cache (logout / troca de usuário). */
  clearCache(): void {
    this._families.set([]);
    this._familiesLoaded.set(false);
  }

  private setFamilies(families: readonly FamilyResponseDTO[]): void {
    this._families.set(families);
    this._familiesLoaded.set(true);
  }
}
