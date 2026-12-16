import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, tap } from 'rxjs';
import { api_service } from '../base-url';
import { Classroom, ClassroomDTO, ClassroomsResponseDTO } from '../../models/classrooms.dto';

@Injectable({ providedIn: 'root' })
export class ClassroomsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = api_service;

  /** Estado compartilhado em signals: o cache é sincronizado entre consumidores. */
  private readonly _turmas = signal<ReadonlyArray<Classroom>>([]);
  private readonly _turmasCarregadas = signal(false);

  readonly turmas = this._turmas.asReadonly();
  readonly turmasCarregadas = this._turmasCarregadas.asReadonly();

  /** Turmas do professor logado. */
  myClassrooms(): Observable<Classroom[]> {
    return this.http.get<ClassroomsResponseDTO>(`${this.baseUrl}/classrooms/my/teacher`).pipe(
      map((res) => this.toClassrooms(res)),
      tap((turmas) => this.setTurmas(turmas)),
    );
  }

  /** Todas as turmas (visão do diretor). */
  getAll(): Observable<Classroom[]> {
    return this.http.get<ClassroomDTO[]>(`${this.baseUrl}/director/classrooms`).pipe(
      map((classrooms) => classrooms.map((dto) => this.toClassroom(dto))),
      tap((turmas) => this.setTurmas(turmas)),
    );
  }

  /** Turmas associadas a um aluno, pelo id do aluno. */
  getClassroomsByStudent(studentId: number): Observable<Classroom[]> {
    return this.http.get<ClassroomsResponseDTO>(`${this.baseUrl}/classrooms/${studentId}`).pipe(
      map((res) => this.toClassrooms(res)),
    );
  }

  create(nome: string): Observable<ClassroomDTO> {
    return this.http.post<ClassroomDTO>(`${this.baseUrl}/director/classrooms`, { name: nome });
  }

  remove(classroomId: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/director/classrooms/${classroomId}`).pipe(
      tap(() => this._turmas.update((lista) => lista.filter((t) => t.id !== classroomId))),
    );
  }

  private setTurmas(turmas: ReadonlyArray<Classroom>): void {
    this._turmas.set(turmas);
    this._turmasCarregadas.set(true);
  }

  /** Ponto único de conversão DTO → model do app. */
  private toClassroom(dto: ClassroomDTO): Classroom {
    return { id: dto.id, nome: dto.name };
  }

  private toClassrooms(res: ClassroomsResponseDTO): Classroom[] {
    return res.classrooms.map((dto) => this.toClassroom(dto));
  }
}
