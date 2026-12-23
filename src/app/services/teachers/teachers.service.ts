import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { api_service } from '../base-url';
import { TeacherDTO, TeacherResponseDTO } from '../../models/teacher.dto';
import { currentSessionToken } from '../session-storage';
import { discardIfStaleSession } from '../current-session';

@Injectable({ providedIn: 'root' })
export class TeachersService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = api_service;

  /** Shared state via signals: the cache is synchronized between consumers. */
  private readonly _teachers = signal<readonly TeacherResponseDTO[]>([]);
  private readonly _teachersLoaded = signal(false);

  readonly teachers = this._teachers.asReadonly();
  readonly teachersLoaded = this._teachersLoaded.asReadonly();

  /** Lists all teachers (director view). */
  list(): Observable<TeacherResponseDTO[]> {
    const originToken = currentSessionToken();
    return this.http.get<TeacherResponseDTO[]>(`${this.baseUrl}/director/teachers`).pipe(
      discardIfStaleSession(originToken),
      tap((teachers) => this.setTeachers(teachers ?? [])),
    );
  }

  /** Registers a new teacher. */
  create(professor: TeacherDTO): Observable<TeacherResponseDTO> {
    return this.http.post<TeacherResponseDTO>(`${this.baseUrl}/director/teachers`, professor);
  }

  /** Removes a teacher by id. */
  remove(teacherId: number): Observable<void> {
    const originToken = currentSessionToken();
    return this.http.delete<void>(`${this.baseUrl}/director/teachers/${teacherId}`).pipe(
      discardIfStaleSession(originToken),
      tap(() => this._teachers.update((lista) => lista.filter((p) => p.teacherId !== teacherId))),
    );
  }

  /** Invalida o cache (logout / troca de usuário). */
  clearCache(): void {
    this._teachers.set([]);
    this._teachersLoaded.set(false);
  }

  private setTeachers(teachers: readonly TeacherResponseDTO[]): void {
    this._teachers.set(teachers);
    this._teachersLoaded.set(true);
  }
}
