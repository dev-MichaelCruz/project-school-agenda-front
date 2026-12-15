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
  });
});