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

    it('usa lista vazia quando a API retorna null', () => {
      service.list().subscribe();

      const req = httpMock.expectOne(`${api_service}/director/families`);
      req.flush(null);

      expect(service.families()).toEqual([]);
      expect(service.familiesLoaded()).toBeTrue();
    });
  });

  describe('remove', () => {
    it('remove a família pelo id do responsável', () => {
      service.remove(7).subscribe();

      const req = httpMock.expectOne(`${api_service}/director/families/7`);
      expect(req.request.method).toBe('DELETE');
      req.flush(null);
    });

    it('atualiza o cache removendo apenas a família deleteada', () => {
      service.list().subscribe();
      const familias = [
        { responsibleId: 1, name: 'Família A', email: 'a@test.com', userId: 1, studentIds: [] },
        { responsibleId: 2, name: 'Família B', email: 'b@test.com', userId: 2, studentIds: [] },
      ];
      httpMock
        .expectOne(`${api_service}/director/families`)
        .flush(familias);

      service.remove(1).subscribe();
      httpMock.expectOne(`${api_service}/director/families/1`).flush(null);

      expect(service.families().map((f) => f.responsibleId)).toEqual([2]);
    });

    it('remove exatamente a família do responsibleId solicitado', () => {
      service.list().subscribe();
      const familias = [
        { responsibleId: 10, name: 'Família X', email: 'x@test.com', userId: 1, studentIds: [] },
        { responsibleId: 20, name: 'Família Y', email: 'y@test.com', userId: 2, studentIds: [] },
        { responsibleId: 30, name: 'Família Z', email: 'z@test.com', userId: 3, studentIds: [] },
      ];
      httpMock
        .expectOne(`${api_service}/director/families`)
        .flush(familias);

      service.remove(20).subscribe();
      httpMock.expectOne(`${api_service}/director/families/20`).flush(null);

      // Verificação por CONTEÚDO e IDs (não apenas tamanho): a exclusão
      // remove exatamente a família pedida e mantém as outras intactas.
      expect(service.families().map((f) => f.responsibleId)).toEqual([10, 30]);
      expect(service.families().find((f) => f.responsibleId === 20)).toBeUndefined();
    });

    it('clearCache zera o cache de famílias', () => {
      service.list().subscribe();
      httpMock
        .expectOne(`${api_service}/director/families`)
        .flush([{ responsibleId: 1, name: 'Família A', email: 'a@test.com', userId: 1, studentIds: [] }]);
      expect(service.families().length).toBe(1);

      service.clearCache();
      expect(service.families()).toEqual([]);
      expect(service.familiesLoaded()).toBeFalse();
    });
  });
});