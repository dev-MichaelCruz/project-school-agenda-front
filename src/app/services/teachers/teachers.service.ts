import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { api_service } from '../base-url';
import { TeacherDTO, TeacherResponseDTO } from '../../models/teacher.dto';

@Injectable({ providedIn: 'root' })
export class TeachersService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = api_service;

  /** Estado compartilhado em signals: o cache é sincronizado entre consumidores. */
  private readonly _professores = signal<ReadonlyArray<TeacherResponseDTO>>([]);
  private readonly _professoresCarregadas = signal(false);

  readonly professores = this._professores.asReadonly();
  readonly professoresCarregadas = this._professoresCarregadas.asReadonly();

  /** Lista todos os professores (visão do diretor). */
  list(): Observable<TeacherResponseDTO[]> {
    return this.http.get<TeacherResponseDTO[]>(`${this.baseUrl}/director/teachers`).pipe(
      tap((professores) => this.setProfessores(professores ?? [])),
    );
  }

  /** Cadastra um novo professor. */
  create(professor: TeacherDTO): Observable<TeacherResponseDTO> {
    return this.http.post<TeacherResponseDTO>(`${this.baseUrl}/director/teachers`, professor);
  }

  /** Remove um professor pelo id. */
  remove(teacherId: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/director/teachers/${teacherId}`).pipe(
      tap(() => this._professores.update((lista) => lista.filter((p) => p.teacherId !== teacherId))),
    );
  }

  private setProfessores(professores: ReadonlyArray<TeacherResponseDTO>): void {
    this._professores.set(professores);
    this._professoresCarregadas.set(true);
  }
}
