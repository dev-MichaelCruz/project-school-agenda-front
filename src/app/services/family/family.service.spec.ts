import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { FamilyService } from './family.service';
import { api_service } from '../base-url';
import { FamilyDTO } from '../../models/family.dto';

describe('FamilyService', () => {
  let service: FamilyService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(FamilyService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('create', () => {
    it('envia a nova família para a API', () => {
      const familia: FamilyDTO = {
        firstName: 'Maria',
        lastName: 'Silva',
        email: 'maria@escola.com',
        password: 'senha123',
        children: [],
      };

      service.create(familia).subscribe();

      const req = httpMock.expectOne(`${api_service}/director/families`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(familia);
      req.flush({ email: familia.email, name: 'Maria Silva', responsibleId: 1, studentIds: [], userId: 2 });
    });
  });

  describe('list', () => {
    it('lista as famílias do diretor', () => {
      service.list().subscribe();

      const req = httpMock.expectOne(`${api_service}/director/families`);
      expect(req.request.method).toBe('GET');
      req.flush([]);
    });
  });

  describe('remove', () => {
    it('remove a família pelo id do responsável', () => {
      service.remove(7).subscribe();

      const req = httpMock.expectOne(`${api_service}/director/families/7`);
      expect(req.request.method).toBe('DELETE');
      req.flush(null);
    });
  });
});