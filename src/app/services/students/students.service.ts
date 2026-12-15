import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { Student, StudentDTO } from '../../models/students.dto';
import { api_service } from '../base-url';

@Injectable({ providedIn: 'root' })
export class StudentsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = api_service;

  /** Alunos vinculados ao responsável logado. */
  myStudents(): Observable<Student[]> {
    return this.http.get<StudentDTO[]>(`${this.baseUrl}/students/my/responsible`).pipe(
      map((dtos) => dtos.map((dto) => this.toStudent(dto))),
    );
  }

  /** Ponto único de conversão DTO → model do app. */
  private toStudent(dto: StudentDTO): Student {
    return { id: dto.id, nome: dto.name, sexo: dto.gender === 'MALE' ? 'M' : 'F' };
  }
}
