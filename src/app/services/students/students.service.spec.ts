import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { StudentsService } from './students.service';
import { api_service } from '../base-url';
import { StudentDTO } from '../../models/students.dto';

describe('StudentsService', () => {
  let service: StudentsService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(StudentsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('myStudents', () => {
    it('busca os alunos do responsável logado', () => {
      service.myStudents().subscribe();

      const req = httpMock.expectOne(`${api_service}/students/my/responsible`);
      expect(req.request.method).toBe('GET');
      req.flush([]);
    });

    it('mapeia o DTO da API para o model do app', () => {
      const dtos: StudentDTO[] = [
        { id: 1, name: 'Ana', gender: 'FEMALE', birthDate: '2015-01-01', classroomId: 2, classroomName: 'Turma A' },
        { id: 2, name: 'Beto', gender: 'MALE', birthDate: '2014-05-05', classroomId: 2, classroomName: 'Turma A' },
      ];

      service.myStudents().subscribe((students) => {
        expect(students).toEqual([
          { id: 1, name: 'Ana', gender: 'F' },
          { id: 2, name: 'Beto', gender: 'M' },
        ]);
      });

      const req = httpMock.expectOne(`${api_service}/students/my/responsible`);
      req.flush(dtos);
    });
  });

  describe('getByClassroom', () => {
    it('mapeia os alunos da turma pelo id da turma', () => {
      service.getByClassroom(3).subscribe((students) => {
        expect(students).toEqual([{ id: 7, name: 'Aluno A', gender: 'M' }]);
      });

      const req = httpMock.expectOne(`${api_service}/classrooms/3/students`);
      expect(req.request.method).toBe('GET');
      req.flush({
        students: [{
          id: 7,
          name: 'Aluno A',
          birthDate: '2015-01-01',
          gender: 'MALE',
          classroomId: 3,
          classroomName: 'Turma C',
        }],
      });
    });

    it('alimenta o signal students com os alunos da turma', () => {
      service.getByClassroom(3).subscribe();
      httpMock.expectOne(`${api_service}/classrooms/3/students`).flush({
        students: [{
          id: 7,
          name: 'Aluno A',
          birthDate: '2015-01-01',
          gender: 'MALE',
          classroomId: 3,
          classroomName: 'Turma C',
        }],
      });

      expect(service.students()).toEqual([{ id: 7, name: 'Aluno A', gender: 'M' }]);
    });
  });
});