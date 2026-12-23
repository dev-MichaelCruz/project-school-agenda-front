import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, tap } from 'rxjs';
import { api_service } from '../base-url';
import { Classroom, ClassroomDTO, ClassroomsResponseDTO } from '../../models/classrooms.dto';
import { currentSessionToken } from '../session-storage';
import { discardIfStaleSession } from '../current-session';

@Injectable({ providedIn: 'root' })
export class ClassroomsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = api_service;

  /** Estado compartilhado em signals: o cache é sincronizado entre consumidores. */
  private readonly _classrooms = signal<readonly Classroom[]>([]);
  private readonly _classroomsLoaded = signal(false);

  readonly classrooms = this._classrooms.asReadonly();
  readonly classroomsLoaded = this._classroomsLoaded.asReadonly();

  /** Turmas do professor logado. */
  myClassrooms(): Observable<Classroom[]> {
    const originToken = currentSessionToken();
    return this.http.get<ClassroomsResponseDTO>(`${this.baseUrl}/classrooms/my/teacher`).pipe(
      discardIfStaleSession(originToken),
      map((res) => this.toClassrooms(res)),
      tap((classrooms) => this.setClassrooms(classrooms)),
    );
  }

  /** Todas as turmas (visão do diretor). */
  getAll(): Observable<Classroom[]> {
    const originToken = currentSessionToken();
    return this.http.get<ClassroomDTO[]>(`${this.baseUrl}/director/classrooms`).pipe(
      discardIfStaleSession(originToken),
      map((classrooms) => classrooms.map((dto) => this.toClassroom(dto))),
      tap((classrooms) => this.setClassrooms(classrooms)),
    );
  }

  /** Turmas do aluno, buscadas pelo id do aluno. */
  getClassroomsByStudent(studentId: number): Observable<Classroom[]> {
    return this.http.get<ClassroomsResponseDTO>(`${this.baseUrl}/classrooms/${studentId}`).pipe(
      map((res) => this.toClassrooms(res)),
    );
  }

  create(nome: string): Observable<ClassroomDTO> {
    return this.http.post<ClassroomDTO>(`${this.baseUrl}/director/classrooms`, { name: nome });
  }

  remove(classroomId: number): Observable<void> {
    const originToken = currentSessionToken();
    return this.http.delete<void>(`${this.baseUrl}/director/classrooms/${classroomId}`).pipe(
      discardIfStaleSession(originToken),
      tap(() => this._classrooms.update((lista) => lista.filter((c) => c.id !== classroomId))),
    );
  }

  /** Invalida o cache (logout / troca de usuário). */
  clearCache(): void {
    this._classrooms.set([]);
    this._classroomsLoaded.set(false);
  }

  private setClassrooms(classrooms: readonly Classroom[]): void {
    this._classrooms.set(classrooms);
    this._classroomsLoaded.set(true);
  }

  /** Ponto único de conversão de ClassroomDTO → model do app. */
  private toClassroom(dto: ClassroomDTO): Classroom {
    return { id: dto.id, name: dto.name };
  }

  private toClassrooms(res: ClassroomsResponseDTO): Classroom[] {
    return res.classrooms.map((dto) => this.toClassroom(dto));
  }
}
