import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, catchError } from 'rxjs';
import { api_service } from '../base-url';
import { Classroom, ClassroomDTO, ClassroomsResponseDTO } from '../../models/classrooms.dto';

@Injectable({ providedIn: 'root' })
export class ClassroomsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = api_service;

  myClassrooms(): Observable<Classroom[]> {
    return this.http.get<ClassroomsResponseDTO>(`${this.baseUrl}/classrooms/my/teacher`).pipe(
      map((res: ClassroomsResponseDTO) =>
        res.classrooms.map((c: ClassroomDTO) => ({ id: c.id, nome: c.name })),
      ),
    );
  }

  getAll(): Observable<Classroom[]> {
    return this.http.get<ClassroomDTO[]>(`${this.baseUrl}/director/classrooms`).pipe(
      map((classrooms: ClassroomDTO[]) =>
        classrooms.map((c: ClassroomDTO) => ({ id: c.id, nome: c.name })),
      ),
    );
  }

  create(nome: string): Observable<ClassroomDTO> {
    return this.http.post<ClassroomDTO>(`${this.baseUrl}/director/classrooms`, { name: nome });
  }

  remove(classroomId: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/director/classrooms/${classroomId}`).pipe(
      catchError((error) => {
        console.error('Erro ao deletar turma:', error);
        throw error;
      }),
    );
  }

  getMyStudentsByClassroom(classroomId: number): Observable<Classroom[]> {
    return this.http.get<ClassroomsResponseDTO>(`${this.baseUrl}/classrooms/${classroomId}`).pipe(
      map((res) => res.classrooms.map((c: ClassroomDTO) => ({ id: c.id, nome: c.name }))),
    );
  }

  getStudentsByClassroom(classroomId: number): Observable<Classroom[]> {
    return this.http.get<ClassroomsResponseDTO>(`${this.baseUrl}/classrooms/${classroomId}`).pipe(
      map((res) => res.classrooms.map((c: ClassroomDTO) => ({ id: c.id, nome: c.name }))),
    );
  }
}
