import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { api_service } from '../base-url';
import { Classroom, ClassroomDTO, ClassroomsResponseDTO } from '../../models/classrooms.dto';

@Injectable({ providedIn: 'root' })
export class ClassroomsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = api_service;

  /** Turmas do professor logado. */
  myClassrooms(): Observable<Classroom[]> {
    return this.http.get<ClassroomsResponseDTO>(`${this.baseUrl}/classrooms/my/teacher`).pipe(
      map((res) => this.toClassrooms(res)),
    );
  }

  /** Todas as turmas (visão do diretor). */
  getAll(): Observable<Classroom[]> {
    return this.http.get<ClassroomDTO[]>(`${this.baseUrl}/director/classrooms`).pipe(
      map((classrooms) => classrooms.map((dto) => this.toClassroom(dto))),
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
    return this.http.delete<void>(`${this.baseUrl}/director/classrooms/${classroomId}`);
  }

  /** Ponto único de conversão DTO → model do app. */
  private toClassroom(dto: ClassroomDTO): Classroom {
    return { id: dto.id, nome: dto.name };
  }

  private toClassrooms(res: ClassroomsResponseDTO): Classroom[] {
    return res.classrooms.map((dto) => this.toClassroom(dto));
  }
}
