import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, tap } from 'rxjs';
import { api_service } from '../base-url';
import { Classroom, ClassroomDTO, ClassroomsResponseDTO, StudentsByClassroomResponseDTO } from '../../models/classrooms.dto';
import { Student, StudentDTO } from '../../models/students.dto';

@Injectable({ providedIn: 'root' })
export class ClassroomsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = api_service;

  /** Estado compartilhado em signals: o cache é sincronizado entre consumidores. */
  private readonly _classrooms = signal<ReadonlyArray<Classroom>>([]);
  private readonly _classroomsLoaded = signal(false);

  readonly classrooms = this._classrooms.asReadonly();
  readonly classroomsLoaded = this._classroomsLoaded.asReadonly();

  /** Turmas do professor logado. */
  myClassrooms(): Observable<Classroom[]> {
    return this.http.get<ClassroomsResponseDTO>(`${this.baseUrl}/classrooms/my/teacher`).pipe(
      map((res) => this.toClassrooms(res)),
      tap((classrooms) => this.setClassrooms(classrooms)),
    );
  }

  /** Todas as turmas (visão do diretor). */
  getAll(): Observable<Classroom[]> {
    return this.http.get<ClassroomDTO[]>(`${this.baseUrl}/director/classrooms`).pipe(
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

  /** Alunos vinculados a uma turma, buscados pelo id da turma. */
  getStudentsByClassroom(classroomId: number): Observable<Student[]> {
    return this.http.get<StudentsByClassroomResponseDTO>(`${this.baseUrl}/classrooms/${classroomId}/students`).pipe(
      map((res) => res.students.map((dto) => this.toStudent(dto))),
    );
  }

  create(nome: string): Observable<ClassroomDTO> {
    return this.http.post<ClassroomDTO>(`${this.baseUrl}/director/classrooms`, { name: nome });
  }

  remove(classroomId: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/director/classrooms/${classroomId}`).pipe(
      tap(() => this._classrooms.update((lista) => lista.filter((c) => c.id !== classroomId))),
    );
  }

  private setClassrooms(classrooms: ReadonlyArray<Classroom>): void {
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

  /** Ponto único de conversão de StudentDTO → model do app. */
  private toStudent(dto: StudentDTO): Student {
    return { id: dto.id, name: dto.name, gender: dto.gender === 'MALE' ? 'M' : 'F' };
  }
}
