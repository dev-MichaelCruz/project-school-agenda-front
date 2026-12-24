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

    it('usa lista vazia de imagens quando o DTO não as envia', () => {
      const dtos = [
        {
          id: 11,
          studentId: 1,
          studentName: 'Ana',
          authorId: 2,
          authorName: 'Prof',
          authorRole: 'TEACHER',
          title: 'Sem imagens',
          content: 'Conteúdo',
          type: 'BEHAVIOR',
          status: 'OPEN',
          visibleToResponsible: false,
          createdAt: '2026-01-01T12:00:00Z',
          updatedAt: '2026-01-01T12:00:00Z',
          images: undefined,
        },
      ];

      service.list(1).subscribe((notas) => {
        expect(notas[0].imagens).toEqual([]);
      });

      httpMock.expectOne(`${api_service}/notes/student/1`).flush(dtos);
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
      expect(req.request.body.get('images')).toBeNull();
      req.flush(null);
    });

    it('anexa a imagem quando informada', () => {
      const imagem = new File(['png'], 'foto.png', { type: 'image/png' });

      service.create(1, 'Texto com imagem', false, imagem).subscribe();

      const req = httpMock.expectOne(`${api_service}/notes`);
      expect(req.request.body.get('visibleToResponsible')).toBe('false');
      expect(req.request.body.get('images')).toBe(imagem);
      req.flush(null);
    });
  });

  describe('cache por conteúdo e id', () => {
    function nota(id: number, content: string, studentId = 1): NoteDTO {
      return {
        id,
        studentId,
        studentName: 'Aluno',
        authorId: 2,
        authorName: 'Prof',
        authorRole: 'TEACHER',
        title: 'Anotação',
        content,
        type: 'BEHAVIOR',
        status: 'OPEN',
        visibleToResponsible: true,
        createdAt: '2026-01-01T12:00:00Z',
        updatedAt: '2026-01-01T12:00:00Z',
        images: [],
      };
    }

    it('sobrescreve o cache com as anotações do aluno mais recente', () => {
      // Carga do aluno 1.
      service.list(1).subscribe();
      httpMock
        .expectOne(`${api_service}/notes/student/1`)
        .flush([nota(10, 'Nota do aluno 1')]);
      expect(service.notes().map((n) => n.id)).toEqual([10]);

      // Carga do aluno 2 sobrescreve o cache.
      service.list(2).subscribe();
      httpMock
        .expectOne(`${api_service}/notes/student/2`)
        .flush([nota(20, 'Nota do aluno 2', 2)]);

      // Verificação por CONTEÚDO e IDs: o cache contém exatamente as notas
      // do último aluno, não as do primeiro.
      expect(service.notes().map((n) => n.id)).toEqual([20]);
      expect(service.notes().find((n) => n.id === 10)).toBeUndefined();
      expect(service.notes()[0].texto).toBe('Nota do aluno 2');
    });

    it('clearCache zera o cache de anotações', () => {
      service.list(1).subscribe();
      httpMock
        .expectOne(`${api_service}/notes/student/1`)
        .flush([nota(10, 'Nota')]);
      expect(service.notes().length).toBe(1);

      service.clearCache();
      expect(service.notes()).toEqual([]);
    });
  });
});