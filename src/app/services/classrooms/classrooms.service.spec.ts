import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import {
  HttpClientTestingModule,
  HttpTestingController,
} from '@angular/common/http/testing';

import { ClassroomsService } from './classrooms.service';
import { api_service } from '../base-url';
import { ClassroomDTO } from '../../models/classrooms.dto';

describe('ClassroomsService', () => {
  let service: ClassroomsService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(ClassroomsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('myClassrooms', () => {
    it('mapeia o DTO da API para o model do app', () => {
      const dto: ClassroomDTO[] = [
        { id: 1, name: 'Turma A' },
        { id: 2, name: 'Turma B' },
      ];

      service.myClassrooms().subscribe((classrooms) => {
        expect(classrooms.length).toBe(2);
        expect(classrooms).toEqual([
          { id: 1, name: 'Turma A' },
          { id: 2, name: 'Turma B' },
        ]);
      });

      const req = httpMock.expectOne(`${api_service}/classrooms/my/teacher`);
      expect(req.request.method).toBe('GET');
      req.flush({ teacherId: 9, teacherName: 'Prof', classrooms: dto });
    });
  });

  describe('getAll', () => {
    it('busca todas as turmas do diretor', () => {
      service.getAll().subscribe((classrooms) => {
        expect(classrooms).toEqual([{ id: 1, name: 'Turma A' }]);
      });

      const req = httpMock.expectOne(`${api_service}/director/classrooms`);
      expect(req.request.method).toBe('GET');
      req.flush([{ id: 1, name: 'Turma A' }]);
    });
  });

  describe('getClassroomsByStudent', () => {
    it('mapeia as turmas do aluno pelo id', () => {
      service.getClassroomsByStudent(7).subscribe((classrooms) => {
        expect(classrooms).toEqual([{ id: 3, name: 'Turma C' }]);
      });

      const req = httpMock.expectOne(`${api_service}/classrooms/7`);
      expect(req.request.method).toBe('GET');
      req.flush({ teacherId: 9, teacherName: 'Prof', classrooms: [{ id: 3, name: 'Turma C' }] });
    });
  });

  describe('signals de estado', () => {
    it('alimenta o signal classroomsLoaded após carregar as turmas', () => {
      expect(service.classroomsLoaded()).toBeFalse();

      service.getAll().subscribe();
      httpMock
        .expectOne(`${api_service}/director/classrooms`)
        .flush([{ id: 1, name: 'Turma A' }]);

      expect(service.classroomsLoaded()).toBeTrue();
      expect(service.classrooms()).toEqual([{ id: 1, name: 'Turma A' }]);
    });

    it('remove a turma do signal classrooms após exclusão', () => {
      service.getAll().subscribe();
      httpMock
        .expectOne(`${api_service}/director/classrooms`)
        .flush([
          { id: 1, name: 'Turma A' },
          { id: 2, name: 'Turma B' },
        ]);

      expect(service.classrooms().length).toBe(2);

      service.remove(1).subscribe();
      httpMock.expectOne(`${api_service}/director/classrooms/1`).flush(null);

      expect(service.classrooms()).toEqual([{ id: 2, name: 'Turma B' }]);
    });

    it('remove exatamente a turma do id solicitado, preservando as demais', () => {
      service.getAll().subscribe();
      httpMock
        .expectOne(`${api_service}/director/classrooms`)
        .flush([
          { id: 10, name: 'Turma X' },
          { id: 20, name: 'Turma Y' },
          { id: 30, name: 'Turma Z' },
        ]);

      service.remove(20).subscribe();
      httpMock.expectOne(`${api_service}/director/classrooms/20`).flush(null);

      // Verificação por CONTEÚDO e IDs (não apenas tamanho): a exclusão
      // remove exatamente a turma pedida e mantém as outras intactas.
      expect(service.classrooms().map((c) => c.id)).toEqual([10, 30]);
      expect(service.classrooms().find((c) => c.id === 20)).toBeUndefined();
    });

    it('clearCache zera o cache de turmas', () => {
      service.getAll().subscribe();
      httpMock
        .expectOne(`${api_service}/director/classrooms`)
        .flush([{ id: 1, name: 'Turma A' }]);
      expect(service.classrooms().length).toBe(1);

      service.clearCache();
      expect(service.classrooms()).toEqual([]);
      expect(service.classroomsLoaded()).toBeFalse();
    });
  });

  describe('create', () => {
    it('envia o nome no corpo com a chave da API', () => {
      service.create('Turma Nova').subscribe();

      const req = httpMock.expectOne(`${api_service}/director/classrooms`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ name: 'Turma Nova' });
      req.flush({ id: 10, name: 'Turma Nova' });
    });
  });

  describe('remove', () => {
    it('deleta a turma pelo id', () => {
      service.remove(5).subscribe();

      const req = httpMock.expectOne(`${api_service}/director/classrooms/5`);
      expect(req.request.method).toBe('DELETE');
      req.flush(null);
    });
  });
});
