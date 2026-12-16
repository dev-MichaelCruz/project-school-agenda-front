import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { api_service } from '../base-url';
import { FamilyDTO, FamilyResponseDTO } from '../../models/family.dto';

@Injectable({ providedIn: 'root' })
export class FamilyService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = api_service;

  /** Estado compartilhado em signals: o cache é sincronizado entre consumidores. */
  private readonly _familias = signal<ReadonlyArray<FamilyResponseDTO>>([]);
  private readonly _familiasCarregadas = signal(false);

  readonly familias = this._familias.asReadonly();
  readonly familiasCarregadas = this._familiasCarregadas.asReadonly();

  /** Cadastra uma nova família (responsável + filhos). */
  create(familia: FamilyDTO): Observable<FamilyResponseDTO> {
    return this.http.post<FamilyResponseDTO>(`${this.baseUrl}/director/families`, familia);
  }

  /** Lista todas as famílias (visão do diretor). */
  list(): Observable<FamilyResponseDTO[]> {
    return this.http.get<FamilyResponseDTO[]>(`${this.baseUrl}/director/families`).pipe(
      tap((familias) => this.setFamilias(familias ?? [])),
    );
  }

  /** Remove uma família pelo id do responsável. */
  remove(responsibleId: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/director/families/${responsibleId}`).pipe(
      tap(() =>
        this._familias.update((lista) =>
          lista.filter((familia) => familia.responsibleId !== responsibleId),
        ),
      ),
    );
  }

  private setFamilias(familias: ReadonlyArray<FamilyResponseDTO>): void {
    this._familias.set(familias);
    this._familiasCarregadas.set(true);
  }
}
