import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { NotesService } from './notes.service';
import { api_service } from '../base-url';
import { NoteDTO } from '../../models/notes.dto';

describe('NotesService', () => {
  let service: NotesService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(NotesService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('list', () => {
    it('busca as anotações do aluno', () => {
      service.list(1).subscribe();

      const req = httpMock.expectOne(`${api_service}/notes/student/1`);
      expect(req.request.method).toBe('GET');
      req.flush([]);
    });

    it('mapeia o DTO da API para o model do app', () => {
      const dtos: NoteDTO[] = [
        {
          id: 10,
          studentId: 1,
          studentName: 'Ana',
          authorId: 2,
          authorName: 'Prof',
          authorRole: 'TEACHER',
          title: 'Anotação',
          content: 'Comportamento exemplar',
          type: 'BEHAVIOR',
          status: 'RESOLVED',
          visibleToResponsible: true,
          createdAt: '2026-01-01T12:00:00Z',
          updatedAt: '2026-01-01T12:00:00Z',
          images: [{ id: 1, filename: 'f.png', contentType: 'image/png', size: 1, storageKey: 'k', url: 'http://img/1' }],
        },
      ];

      service.list(1).subscribe((notas) => {
        expect(notas.length).toBe(1);
        expect(notas[0].id).toBe(10);
        expect(notas[0].texto).toBe('Comportamento exemplar');
        expect(notas[0].lida).toBeTrue();
        expect(notas[0].visivelTutores).toBeTrue();
        expect(notas[0].imagens).toEqual(['http://img/1']);
      });

      const req = httpMock.expectOne(`${api_service}/notes/student/1`);
      req.flush(dtos);
    });
  });

  describe('create', () => {
    it('envia os dados da anotação como FormData', () => {
      service.create(1, 'Texto da anotação', true).subscribe();

      const req = httpMock.expectOne(`${api_service}/notes`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body instanceof FormData).toBeTrue();
      expect(req.request.body.get('content')).toBe('Texto da anotação');
      expect(req.request.body.get('studentId')).toBe('1');
      expect(req.request.body.get('title')).toBe('Anotação');
      expect(req.request.body.get('type')).toBe('BEHAVIOR');
      expect(req.request.body.get('visibleToResponsible')).toBe('true');
      req.flush(null);
    });
  });

  describe('setStatus', () => {
    it('atualiza o status da anotação via PATCH', () => {
      const note = { id: 10 } as NoteDTO;

      service.setStatus(note, 'RESOLVED').subscribe();

      const req = httpMock.expectOne(`${api_service}/notes/10`);
      expect(req.request.method).toBe('PATCH');
      expect(req.request.body['status']).toBe('RESOLVED');
      req.flush(null);
    });
  });
});