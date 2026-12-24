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
import { saveSession } from '../session-storage';
import { roleEnum } from '../../types/role';

describe('StudentsService', () => {
  let service: StudentsService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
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

  afterEach(() => {
    httpMock.verify();
    sessionStorage.clear();
  });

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

  describe('isolamento entre sessões', () => {
    it('descarta respostas tardias de uma sessão anterior após logout', () => {
      saveSession({ token: 'tok-old', role: roleEnum.RESPONSIBLE });

      let emitted = 0;
      service.myStudents().subscribe(() => emitted++);
      const req = httpMock.expectOne(`${api_service}/students/my/responsible`);

      // Sessão termina antes da resposta chegar.
      sessionStorage.clear();
      req.flush([]);

      expect(emitted).toBe(0);
      expect(service.students()).toEqual([]);
    });

    it('descarta respostas tardias de uma sessão anterior após troca de usuário', () => {
      saveSession({ token: 'tok-old', role: roleEnum.RESPONSIBLE });

      let emitted = 0;
      service.myStudents().subscribe(() => emitted++);
      const req = httpMock.expectOne(`${api_service}/students/my/responsible`);

      saveSession({ token: 'tok-new', role: roleEnum.TEACHER });
      req.flush([]);

      expect(emitted).toBe(0);
      expect(service.students()).toEqual([]);
    });

    it('aplica respostas da sessão atual', () => {
      saveSession({ token: 'tok-current', role: roleEnum.RESPONSIBLE });

      service.myStudents().subscribe();
      const req = httpMock.expectOne(`${api_service}/students/my/responsible`);
      req.flush([
        { id: 1, name: 'Ana', gender: 'FEMALE', birthDate: '2015-01-01', classroomId: 2, classroomName: 'Turma A' },
      ]);

      expect(service.students()).toEqual([{ id: 1, name: 'Ana', gender: 'F' }]);
    });
  });

  describe('cache por conteúdo e id', () => {
    it('sobrescreve o cache com os alunos da turma mais recente', () => {
      saveSession({ token: 'tok-cache', role: roleEnum.TEACHER });

      // Carga da turma A.
      service.getByClassroom(1).subscribe();
      httpMock.expectOne(`${api_service}/classrooms/1/students`).flush({
        students: [{
          id: 5, name: 'Aluno A', birthDate: '2015-01-01',
          gender: 'MALE', classroomId: 1, classroomName: 'Turma A',
        }],
      });
      expect(service.students().map((s) => s.id)).toEqual([5]);

      // Carga da turma B sobrescreve o cache com o conteúdo de B.
      service.getByClassroom(2).subscribe();
      httpMock.expectOne(`${api_service}/classrooms/2/students`).flush({
        students: [{
          id: 7, name: 'Aluno B', birthDate: '2014-05-05',
          gender: 'FEMALE', classroomId: 2, classroomName: 'Turma B',
        }],
      });

      // Verificação por CONTEÚDO e IDs: o cache contém exatamente os alunos
      // da última turma, não os da anterior.
      expect(service.students().map((s) => s.id)).toEqual([7]);
      expect(service.students().find((s) => s.id === 5)).toBeUndefined();
    });

    it('clearCache zera o cache de alunos', () => {
      saveSession({ token: 'tok-clear', role: roleEnum.TEACHER });

      service.getByClassroom(1).subscribe();
      httpMock.expectOne(`${api_service}/classrooms/1/students`).flush({
        students: [{
          id: 5, name: 'Aluno A', birthDate: '2015-01-01',
          gender: 'MALE', classroomId: 1, classroomName: 'Turma A',
        }],
      });
      expect(service.students().length).toBe(1);

      service.clearCache();
      expect(service.students()).toEqual([]);
    });
  });
});