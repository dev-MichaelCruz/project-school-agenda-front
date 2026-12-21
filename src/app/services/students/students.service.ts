import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, tap } from 'rxjs';
import { Student, StudentDTO } from '../../models/students.dto';
import { api_service } from '../base-url';

@Injectable({ providedIn: 'root' })
export class StudentsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = api_service;

  /** Shared state via signals: the cache is synchronized between consumers. */
  private readonly _students = signal<ReadonlyArray<Student>>([]);

  readonly students = this._students.asReadonly();

  /** Students linked to the logged-in responsible party. */
  myStudents(): Observable<Student[]> {
    return this.http.get<StudentDTO[]>(`${this.baseUrl}/students/my/responsible`).pipe(
      map((dtos) => dtos.map((dto) => this.toStudent(dto))),
      tap((students) => this.setStudents(students)),
    );
  }

  /** Replaces the content of the students signal. */
  private setStudents(students: ReadonlyArray<Student>): void {
    this._students.set(students);
  }

  /** Ponto único de conversão DTO → model do app. */
  private toStudent(dto: StudentDTO): Student {
    return { id: dto.id, name: dto.name, gender: dto.gender === 'MALE' ? 'M' : 'F' };
  }
}
