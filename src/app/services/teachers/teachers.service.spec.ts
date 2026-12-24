import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { TeachersService } from './teachers.service';
import { api_service } from '../base-url';
import { TeacherDTO } from '../../models/teacher.dto';

describe('TeachersService', () => {
  let service: TeachersService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(TeachersService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('list', () => {
    it('lista os professores do diretor', () => {
      service.list().subscribe();

      const req = httpMock.expectOne(`${api_service}/director/teachers`);
      expect(req.request.method).toBe('GET');
      req.flush([]);
    });

    it('usa lista vazia quando a resposta não tem corpo', () => {
      service.list().subscribe();

      const req = httpMock.expectOne(`${api_service}/director/teachers`);
      // null passa pelo HttpClient e exercita o fallback `teachers ?? []`.
      req.flush(null);

      expect(service.teachers()).toEqual([]);
      expect(service.teachersLoaded()).toBeTrue();
    });
  });

  describe('create', () => {
    it('envia o novo professor para a API', () => {
      const professor: TeacherDTO = {
        firstName: 'Pedro',
        lastName: 'Santos',
        email: 'pedro@escola.com',
        password: 'senha123',
        classroomIds: [1, 2],
      };

      service.create(professor).subscribe();

      const req = httpMock.expectOne(`${api_service}/director/teachers`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(professor);
      req.flush({ teacherId: 1, userId: 2, name: 'Pedro Santos', email: professor.email, classrooms: [] });
    });
  });

  describe('remove', () => {
    it('remove o professor pelo id', () => {
      service.remove(3).subscribe();

      const req = httpMock.expectOne(`${api_service}/director/teachers/3`);
      expect(req.request.method).toBe('DELETE');
      req.flush(null);
    });

    it('atualiza o cache removendo apenas o professor deletado', () => {
      service.list().subscribe();
      const professores = [
        { teacherId: 1, name: 'Prof A', email: 'a@test.com', userId: 1, classrooms: [] },
        { teacherId: 2, name: 'Prof B', email: 'b@test.com', userId: 2, classrooms: [] },
      ];
      httpMock
        .expectOne(`${api_service}/director/teachers`)
        .flush(professores);

      service.remove(1).subscribe();
      httpMock.expectOne(`${api_service}/director/teachers/1`).flush(null);

      expect(service.teachers().map((t) => t.teacherId)).toEqual([2]);
    });

    it('remove exatamente o professor do id solicitado, preservando os demais', () => {
      service.list().subscribe();
      const professores = [
        { teacherId: 10, name: 'Prof X', email: 'x@test.com', userId: 1, classrooms: [] },
        { teacherId: 20, name: 'Prof Y', email: 'y@test.com', userId: 2, classrooms: [] },
        { teacherId: 30, name: 'Prof Z', email: 'z@test.com', userId: 3, classrooms: [] },
      ];
      httpMock
        .expectOne(`${api_service}/director/teachers`)
        .flush(professores);

      service.remove(20).subscribe();
      httpMock.expectOne(`${api_service}/director/teachers/20`).flush(null);

      // Verificação por CONTEÚDO e IDs (não apenas tamanho): a exclusão
      // remove exatamente o professor pedido e mantém os outros intactos.
      expect(service.teachers().map((t) => t.teacherId)).toEqual([10, 30]);
      expect(service.teachers().find((t) => t.teacherId === 20)).toBeUndefined();
    });

    it('clearCache zera o cache de professores', () => {
      service.list().subscribe();
      httpMock
        .expectOne(`${api_service}/director/teachers`)
        .flush([{ teacherId: 1, name: 'Prof A', email: 'a@test.com', userId: 1, classrooms: [] }]);
      expect(service.teachers().length).toBe(1);

      service.clearCache();
      expect(service.teachers()).toEqual([]);
      expect(service.teachersLoaded()).toBeFalse();
    });
  });
});