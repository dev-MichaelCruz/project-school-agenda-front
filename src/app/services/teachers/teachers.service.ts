import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { api_service } from '../base-url';
import { TeacherDTO, TeacherResponseDTO } from '../../models/teacher.dto';

@Injectable({ providedIn: 'root' })
export class TeachersService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = api_service;

  /** Lista todos os professores (visão do diretor). */
  list(): Observable<TeacherResponseDTO[]> {
    return this.http.get<TeacherResponseDTO[]>(`${this.baseUrl}/director/teachers`);
  }

  /** Cadastra um novo professor. */
  create(professor: TeacherDTO): Observable<TeacherResponseDTO> {
    return this.http.post<TeacherResponseDTO>(`${this.baseUrl}/director/teachers`, professor);
  }

  /** Remove um professor pelo id. */
  remove(teacherId: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/director/teachers/${teacherId}`);
  }
}
