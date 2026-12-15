import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { api_service } from '../base-url';
import { FamilyDTO, FamilyResponseDTO } from '../../models/family.dto';

@Injectable({ providedIn: 'root' })
export class FamilyService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = api_service;

  /** Cadastra uma nova família (responsável + filhos). */
  create(familia: FamilyDTO): Observable<FamilyResponseDTO> {
    return this.http.post<FamilyResponseDTO>(`${this.baseUrl}/director/families`, familia);
  }

  /** Lista todas as famílias (visão do diretor). */
  list(): Observable<FamilyResponseDTO[]> {
    return this.http.get<FamilyResponseDTO[]>(`${this.baseUrl}/director/families`);
  }

  /** Remove uma família pelo id do responsável. */
  remove(responsibleId: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/director/families/${responsibleId}`);
  }
}
