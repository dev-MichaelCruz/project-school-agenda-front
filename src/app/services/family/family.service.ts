import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { api_service } from '../base-url';
import { FamilyDTO, FamilyResponseDTO } from '../../models/family.dto';

@Injectable({ providedIn: 'root' })
export class FamilyService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = api_service;

  create(familia: FamilyDTO): Observable<FamilyResponseDTO> {
    return this.http.post<FamilyResponseDTO>(`${this.baseUrl}/director/families`, familia);
  }

  list(): Observable<FamilyResponseDTO[]> {
    return this.http.get<FamilyResponseDTO[]>(`${this.baseUrl}/director/families`);
  }

  remove(responsibleId: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/director/families/${responsibleId}`);
  }
}
