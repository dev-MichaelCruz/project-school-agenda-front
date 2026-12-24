import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, tap } from 'rxjs';
import { Student, StudentDTO } from '../../models/students.dto';
import { StudentsByClassroomResponseDTO } from '../../models/classrooms.dto';
import { api_service } from '../base-url';
import { currentSessionToken } from '../session-storage';
import { discardIfStaleSession } from '../current-session';

@Injectable({ providedIn: 'root' })
export class StudentsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = api_service;

  /** Shared state via signals: the cache is synchronized between consumers. */
  private readonly _students = signal<readonly Student[]>([]);

  readonly students = this._students.asReadonly();

  /** Students linked to the logged-in responsible party. */
  myStudents(): Observable<Student[]> {
    const originToken = currentSessionToken();
    return this.http.get<StudentDTO[]>(`${this.baseUrl}/students/my/responsible`).pipe(
      discardIfStaleSession(originToken),
      map((dtos) => dtos.map((dto) => this.toStudent(dto))),
      tap((students) => this.setStudents(students)),
    );
  }

  /**
   * Alunos vinculados a uma turma, buscados pelo id da turma.
   *
   * O consumidor é responsável por descartar respostas obsoletas
   * (switchMap/guard de seleção) para que dados de uma turma anterior
   * nunca sobrescrevam o cache da seleção atual.
   */
  getByClassroom(classroomId: number): Observable<Student[]> {
    const originToken = currentSessionToken();
    return this.http
      .get<StudentsByClassroomResponseDTO>(`${this.baseUrl}/classrooms/${classroomId}/students`)
      .pipe(
        discardIfStaleSession(originToken),
        map((res) => res.students.map((dto) => this.toStudent(dto))),
        tap((students) => this.setStudents(students)),
      );
  }

  /** Invalida o cache (logout / troca de usuário). */
  clearCache(): void {
    this._students.set([]);
  }

  /**
   * Replaces the content of the students signal. O token de origem é
   * revalidado aqui: respostas tardias de sessões anteriores são ignoradas.
   */
  private setStudents(students: readonly Student[]): void {
    this._students.set(students);
  }

  /** Ponto único de conversão DTO → model do app. */
  private toStudent(dto: StudentDTO): Student {
    return { id: dto.id, name: dto.name, gender: dto.gender === 'MALE' ? 'M' : 'F' };
  }
}
