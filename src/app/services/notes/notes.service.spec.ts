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
import { saveSession, clearSession } from '../session-storage';
import { roleEnum } from '../../types/role';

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

  afterEach(() => {
    httpMock.verify();
    clearSession();
  });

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

    it('inscrição obsoleta de sessão anterior não dispara requisição nem invalida a requisição válida atual', () => {
      const dtoAlunoB: NoteDTO = {
        id: 21,
        studentId: 2,
        studentName: 'Bruno',
        authorId: 2,
        authorName: 'Prof',
        authorRole: 'TEACHER',
        title: 'Nota de B',
        content: 'Conteúdo',
        type: 'BEHAVIOR',
        status: 'OPEN',
        visibleToResponsible: true,
        createdAt: '2026-01-01T12:00:00Z',
        updatedAt: '2026-01-01T12:00:00Z',
        images: [],
      };

      // 1) Observable criado DURANTE a sessão A, sem subscribe.
      saveSession({ token: 'token-a', role: roleEnum.TEACHER });
      const obsSessaoA = service.list(1);

      // 2) Troca para a sessão B com clearCache.
      saveSession({ token: 'token-b', role: roleEnum.TEACHER });
      service.clearCache();

      // 3) Requisição Válida da sessão B em voo.
      service.list(2).subscribe((notas) => {
        expect(notas.length).toBe(1);
        expect(service.notes().length).toBe(1);
      });
      const reqB = httpMock.expectOne(`${api_service}/notes/student/2`);

      // 4) Subscribe no Observable obsoleto da sessão A: a validação de
      //    sessão acontece ANTES do incremento de cacheGeneration e da
      //    requisição — nenhuma requisição antiga é disparada.
      let emitiuNext = false;
      let completouSemNext = false;
      obsSessaoA.subscribe({
        next: () => (emitiuNext = true),
        complete: () => (completouSemNext = true),
      });
      httpMock.expectNone(`${api_service}/notes/student/1`);
      // A inscrição obsoleta COMPLETA sem emitir next.
      expect(completouSemNext).toBeTrue();
      expect(emitiuNext).toBeFalse();

      // 5) A requisição válida de B conclui: seus dados chegam ao consumidor
      //    e ao cache — a inscrição obsoleta não a invalidou.
      reqB.flush([dtoAlunoB]);
      expect(service.notes().length).toBe(1);
      expect(service.notes()[0].id).toBe(21);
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

  describe('concorrência GET × PATCH (escrita confirmada tem prioridade)', () => {
    /**
     * Garante isolamento entre casos: o Map `confirmedWrites` é um campo
     * PRIVADO da instância do serviço e persiste entre os testes do caso de
     * teste. Uma entrada confirmada de um caso anterior (ex.: PATCH sem
     * syncStatus ou sem GET posterior) vazaria para os próximos e distorceria
     * as asserções. `clearCache()` zera o Map e o cache — chamado antes de
     * cada caso para começar do estado real.
     */
    beforeEach(() => {
      service.clearCache();
    });

    /** DTO OPEN com a forma completa usada nos testes deste describe. */
    function notaOpen(id: number, studentId = 1): NoteDTO {
      return {
        id,
        studentId,
        studentName: 'Aluno',
        authorId: 2,
        authorName: 'Prof',
        authorRole: 'TEACHER',
        title: 'Anotação',
        content: 'Conteúdo',
        type: 'BEHAVIOR',
        status: 'OPEN',
        visibleToResponsible: true,
        createdAt: '2026-01-01T12:00:00Z',
        updatedAt: '2026-01-01T12:00:00Z',
        images: [],
      };
    }

    it('GET obsoleta não desfaz PATCH confirmado: lida E raw.status RESOLVED', () => {
      // 1. Abre a nota OPEN (GET inicial responde com OPEN).
      service.list(1).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([notaOpen(10)]);
      expect(service.notes()[0].lida).toBeFalse();
      expect(service.notes()[0].raw.status).toBe('OPEN');

      // 2. Usuário resolve a nota → PATCH pendente.
      service.setStatus(notaOpen(10), 'RESOLVED').subscribe();
      const patch = httpMock.expectOne(`${api_service}/notes/10`);
      expect(patch.request.method).toBe('PATCH');

      // 3. Usuário fecha o detalhe e dispara um refresh manual (nova GET)
      //    ANTES do PATCH responder.
      service.list(1).subscribe();
      const staleGet = httpMock.expectOne(`${api_service}/notes/student/1`);

      // 4. PATCH chega com sucesso (registrado como escrita confirmada).
      patch.flush(null);

      // 5. A GET obsoleta responde com o DTO antigo (status OPEN) — ela NÃO
      //    pode desfazer a escrita confirmada no cache.
      staleGet.flush([notaOpen(10)]);

      // Verificação final: o cache mantém RESOLVED tanto no model (`lida`)
      // quanto no DTO cru (`raw.status`).
      expect(service.notes().length).toBe(1);
      expect(service.notes()[0].lida).toBeTrue();
      expect(service.notes()[0].raw.status).toBe('RESOLVED');
    });

    it('PATCH respondendo DEPOIS da GET obsoleta: escrita confirmada vence', () => {
      // GET inicial com a nota OPEN.
      service.list(1).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([notaOpen(10)]);

      // GET manual em voo (responde antes do PATCH) + PATCH pendente.
      service.list(1).subscribe();
      const staleGet = httpMock.expectOne(`${api_service}/notes/student/1`);
      service.setStatus(notaOpen(10), 'RESOLVED').subscribe();
      const patch = httpMock.expectOne(`${api_service}/notes/10`);

      // Ordem invertida: GET obsoleta responde PRIMEIRO (DTO OPEN). Como o
      // PATCH ainda não confirmou, nada registra a escrita: o cache fica
      // OPEN. Depois o PATCH confirma (RESOLVED) e o consumidor sincroniza
      // o cache via syncStatus.
      staleGet.flush([notaOpen(10)]);
      expect(service.notes()[0].lida).toBeFalse(); // ainda OPEN no cache

      patch.flush(null);
      service.syncStatus(10, 'RESOLVED');

      expect(service.notes()[0].lida).toBeTrue();
      expect(service.notes()[0].raw.status).toBe('RESOLVED');
    });

    it('falha do PATCH não registra escrita confirmada: cache permanece OPEN', () => {
      service.list(1).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([notaOpen(10)]);

      // GET obsoleta em voo + PATCH que FALHA (sem callback de sucesso).
      service.list(1).subscribe();
      const staleGet = httpMock.expectOne(`${api_service}/notes/student/1`);
      service
        .setStatus(notaOpen(10), 'RESOLVED')
        .subscribe({ error: () => undefined });
      const patch = httpMock.expectOne(`${api_service}/notes/10`);
      patch.flush(null, { status: 500, statusText: 'Server Error' });

      // Sem escrita confirmada registrada, a GET obsoleta aplica o DTO OPEN
      // sem contestação — o cache continua refletindo OPEN.
      staleGet.flush([notaOpen(10)]);
      expect(service.notes()[0].lida).toBeFalse();
      expect(service.notes()[0].raw.status).toBe('OPEN');
    });

    it('GET posterior ao PATCH aplica o DTO do servidor (mesmo divergente) e libera a proteção', () => {
      service.list(1).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([notaOpen(10)]);

      // PATCH confirmado registrado.
      service.setStatus(notaOpen(10), 'RESOLVED').subscribe();
      httpMock.expectOne(`${api_service}/notes/10`).flush(null);

      // Requisito (rodada 7): uma leitura NOVA (iniciada após a conclusão do
      // PATCH) reflete o estado atual do servidor. Com DTO confirmatório, o
      // cache permanece RESOLVED via DTO e a proteção deixa de existir.
      service.list(1).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([
        { ...notaOpen(10), status: 'RESOLVED' },
      ]);

      expect(service.notes()[0].lida).toBeTrue();
      expect(service.notes()[0].raw.status).toBe('RESOLVED');

      // Uma leitura NOVA legítima com DTO divergente (reversão no servidor)
      // também é aceita — sem exigir leitura intermediária confirmatória.
      service.list(1).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([notaOpen(10)]);

      expect(service.notes()[0].lida).toBeFalse();
      expect(service.notes()[0].raw.status).toBe('OPEN');
    });

    it('clearCache zera as escritas confirmadas pendentes', () => {
      service.list(1).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([notaOpen(10)]);

      // PATCH confirmado registrado (escrita pendente no Map).
      service.setStatus(notaOpen(10), 'RESOLVED').subscribe();
      httpMock.expectOne(`${api_service}/notes/10`).flush(null);

      // Logout: invalida cache e escritas confirmadas.
      service.clearCache();
      expect(service.notes()).toEqual([]);

      // Nova carga do MESMO aluno: sem entrada confirmada, o DTO OPEN é
      // aplicado sem contestação (estado real do servidor após o logout).
      service.list(1).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([notaOpen(10)]);
      expect(service.notes()[0].lida).toBeFalse();
      expect(service.notes()[0].raw.status).toBe('OPEN');
    });

    it('isolamento entre alunos: GET do aluno 2 não aplica escrita do aluno 1', () => {
      // Aluno 1 com nota 10, escrita confirmada registrada.
      service.list(1).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([notaOpen(10, 1)]);
      service.setStatus(notaOpen(10, 1), 'RESOLVED').subscribe();
      httpMock.expectOne(`${api_service}/notes/10`).flush(null);

      // GET do aluno 2 (nota 20 pertence ao aluno 2): a entrada confirmada
      // do aluno 1 NÃO pode ser aplicada a uma nota de outro aluno.
      service.list(2).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/2`).flush([notaOpen(20, 2)]);

      expect(service.notes().length).toBe(1);
      expect(service.notes()[0].id).toBe(20);
      expect(service.notes()[0].lida).toBeFalse(); // OPEN, sem contestação indevida
      expect(service.notes()[0].raw.status).toBe('OPEN');
    });

    it('GET do aluno 2 não interfere na escrita do aluno 1: nova leitura do aluno 1 aceita o estado do servidor', () => {
      // Aluno 1 com nota 10 + escrita confirmada.
      service.list(1).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([notaOpen(10, 1)]);
      service.setStatus(notaOpen(10, 1), 'RESOLVED').subscribe();
      httpMock.expectOne(`${api_service}/notes/10`).flush(null);

      // GET do aluno 2 responde (nota 20): leitura independente — a escrita
      // anterior do aluno 1 não a contesta.
      service.list(2).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/2`).flush([notaOpen(20, 2)]);

      // GET do aluno 1 novamente (DTO OPEN): leitura NOVA, iniciada após a
      // conclusão da escrita — reflete o estado atual do servidor (requisito
      // da rodada 7), sem exigir leitura intermediária confirmatória.
      service.list(1).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([notaOpen(10, 1)]);

      expect(service.notes().length).toBe(1);
      expect(service.notes()[0].id).toBe(10);
      expect(service.notes()[0].lida).toBeFalse();
      expect(service.notes()[0].raw.status).toBe('OPEN');
    });

    // ─────────────────────────────────────────────────────────────────────
    // Regressões da rodada 8: leituras descartadas (cacheGeneration
    // invalidada) NÃO podem ter efeitos colaterais — não podem executar a
    // reconciliação (que remove entradas de confirmedWrites) nem alterar o
    // cachedStudentId. O contexto da leitura (token, geração, revisão) é
    // capturado no momento da INSCRIÇÃO do Observable (defer).
    // ─────────────────────────────────────────────────────────────────────

    it('GET descartada por nova geração não modifica confirmedWrites', () => {
      // 1. Aluno 1 com nota 10 + escrita confirmada registrada.
      service.list(1).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([notaOpen(10, 1)]);
      service.setStatus(notaOpen(10, 1), 'RESOLVED').subscribe();
      httpMock.expectOne(`${api_service}/notes/10`).flush(null);

      // 2. Leitura em voo do aluno 1 (criada e INSCRITA, ainda não
      //    respondida) com um PATCH confirmado sobre a nota 10: a escrita
      //    fica registrada em confirmedWrites.
      service.list(1).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([notaOpen(10, 1)]);
      service.setStatus(notaOpen(10, 1), 'RESOLVED').subscribe();
      httpMock.expectOne(`${api_service}/notes/10`).flush(null);

      // 3. Nova leitura em voo do aluno 1 (em voo, ainda não respondida) e
      //    leitura do aluno 2 INSCRITA: a geração do aluno 1 é invalidada
      //    pela geração vigente da carga do aluno 2 (passo 4).
      service.list(1).subscribe();
      service.list(2).subscribe();

      // 4. A resposta obsoleta do aluno 1 chega agora, trazendo o DTO
      //    divergente (OPEN — reversão legítima que, sem proteção, o cache
      //    aceitaria). Ela é descartada pela geração: não pode alterar o
      //    cache, e — o ponto central desta regressão — não pode executar a
      //    reconciliação que removeria a entrada de confirmedWrites (um
      //    `return` dentro do tap NÃO interrompe o pipeline RxJS).
      httpMock.expectOne(`${api_service}/notes/student/2`).flush([]);
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([notaOpen(10, 1)]);

      // 5. A resposta obsoleta não sobrescreveu o cache: ele não contém a
      //    nota do aluno 1 (a carga do aluno 2 o repôs com lista vazia).
      expect(service.notes().find((n) => n.id === 10)).toBeUndefined();

      // 6. Prova OBSERVÁVEL de que confirmedWrites sobreviveu: uma NOVA
      //    leitura do aluno 1 captura a revisão ATUAL (igual à da escrita
      //    confirmada) e, portanto, não é obsoleta — se a entrada
      //    confirmada continuasse registrada, o DTO divergente (OPEN) seria
      //    aceito legitimamente. Se a leitura descartada do passo 4 a
      //    tivesse removido de confirmedWrites, o status permaneceria
      //    OPEN localmente e a reconciliação o devolveria como RESOLVED —
      //    o que é exatamente o vazamento que esta regressão proíbe.
      service.list(1).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([notaOpen(10, 1)]);
      expect(service.notes()[0].lida).toBeFalse();
      expect(service.notes()[0].raw.status).toBe('OPEN');
    });

    it('GET descartada por clearCache não produz efeitos colaterais no cache', () => {
      // 1. Carrega o aluno 1 e dispara um refresh em voo.
      service.list(1).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([notaOpen(10, 1)]);
      service.list(1).subscribe();
      const inFlightGet = httpMock.expectOne(`${api_service}/notes/student/1`);

      // 2. clearCache invalida o cache (e a geração da leitura em voo).
      service.clearCache();
      expect(service.notes()).toEqual([]);

      // 3. A leitura obsoleta responde: não repopula o cache limpo.
      inFlightGet.flush([notaOpen(10, 1)]);
      expect(service.notes()).toEqual([]);

      // 4. Uma NOVA leitura do aluno 1 após o clearCache funciona
      //    normalmente — nada da leitura descartada contaminou a seguinte.
      service.list(1).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([notaOpen(10, 1)]);
      expect(service.notes().length).toBe(1);
      expect(service.notes()[0].raw.status).toBe('OPEN');
    });

    it('Observable criado antes do PATCH e inscrito após sua confirmação usa a revisão da inscrição', () => {
      // 1. Aluno 1 com nota 10 no cache.
      service.list(1).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([notaOpen(10, 1)]);

      // 2. PATCH confirmado (revisão de escrita incrementada).
      service.setStatus(notaOpen(10, 1), 'RESOLVED').subscribe();
      httpMock.expectOne(`${api_service}/notes/10`).flush(null);

      // 3. Uma leitura é CRIADA (cold) antes de qualquer leitura responder
      //    e INSCRITA APÓS a confirmação do PATCH: o defer captura a
      //    revisão vigente no momento da INSCRIÇÃO — que é POSTERIOR à
      //    escrita confirmada. A criação antecipada do Observable não
      //    antecede a escrita para fins de reconciliação.
      const deferred = service.list(1);
      deferred.subscribe();
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([notaOpen(10, 1)]);

      // 4. Como a leitura foi INICIADA após a confirmação, o DTO
      //    divergente (OPEN — reversão legítima do servidor) é aceito: não
      //    se exige leitura intermediária com RESOLVED.
      expect(service.notes()[0].lida).toBeFalse();
      expect(service.notes()[0].raw.status).toBe('OPEN');
    });

    it('resposta antiga do aluno A não apaga as notas atuais do aluno B: não emite next e não toca o cache', () => {
      // 1. GET antiga do aluno 1 em voo (ainda não respondida).
      const stale = service.list(1);
      let staleEmitted = false;
      stale.subscribe(() => (staleEmitted = true));

      // 2. Nova carga do aluno 2 responde com suas notas.
      service.list(2).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/2`).flush([notaOpen(20, 2)]);
      expect(service.notes().map((n) => n.id)).toEqual([20]);

      // 3. A GET antiga do aluno 1 responde agora (geração obsoleta).
      const staleRequest = httpMock.expectOne(`${api_service}/notes/student/1`);
      staleRequest.flush([notaOpen(10, 1)]);

      // 4. Regressão (pendência 1): a resposta descartada NÃO emite next —
      //    o valor inválido nunca chega ao consumidor.
      expect(staleEmitted).toBeFalse();
      // 5. E não apaga as anotações atuais do aluno B.
      expect(service.notes().map((n) => n.id)).toEqual([20]);
    });

    it('resposta vazia VÁLIDA (mesma geração) limpa a lista normalmente', () => {
      // 1. Carrega o aluno 1 com uma nota.
      service.list(1).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([notaOpen(10, 1)]);
      expect(service.notes().length).toBe(1);

      // 2. Nova carga do MESMO aluno (geração vigente) retorna lista vazia:
      //    é um resultado legítimo — não descarte — e limpa a lista.
      service.list(1).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([]);
      expect(service.notes()).toEqual([]);
    });

    it('chamar list() sem subscribe não invalide uma GET em andamento', () => {
      // 1. GET do aluno 1 em voo (inscrita, ainda não respondida).
      service.list(1).subscribe();
      const inFlight = httpMock.expectOne(`${api_service}/notes/student/1`);

      // 2. Uma segunda leitura é CHAMADA mas NUNCA inscrita: a criação do
      //    Observable não pode ter efeitos — a geração da leitura em voo
      //    permanece válida.
      service.list(2);

      // 3. A resposta em voo é aplicada normalmente (não foi descartada).
      inFlight.flush([notaOpen(10, 1)]);
      expect(service.notes().map((n) => n.id)).toEqual([10]);
    });

    it('inscrições independentes no MESMO Observable capturam revisões próprias', () => {
      // 1. Carrega o aluno 1 com nota 10.
      service.list(1).subscribe();
      httpMock.expectOne(`${api_service}/notes/student/1`).flush([notaOpen(10, 1)]);

      // 2. UM Observable, duas inscrições espalhadas no tempo: a primeira é
      //    criada e inscrita ANTES do PATCH; a segunda, DEPOIS da
      //    confirmação (cada inscrição captura a revisão vigente no seu
      //    próprio momento de início).
      const observable = service.list(1);
      observable.subscribe();
      const firstRequest = httpMock.expectOne(`${api_service}/notes/student/1`);

      service.setStatus(notaOpen(10, 1), 'RESOLVED').subscribe();
      httpMock.expectOne(`${api_service}/notes/10`).flush(null);

      observable.subscribe();
      const secondRequest = httpMock.expectOne(`${api_service}/notes/student/1`);

      // 3. A primeira inscrição (pré-PATCH) é obsoleta: a escrita
      //    confirmada prevalece sobre o DTO divergente.
      firstRequest.flush([notaOpen(10, 1)]);
      expect(service.notes()[0].lida).toBeTrue();
      expect(service.notes()[0].raw.status).toBe('RESOLVED');

      // 4. A segunda inscrição (pós-PATCH) é legítima: aceita o estado
      //    divergente do servidor.
      secondRequest.flush([notaOpen(10, 1)]);
      expect(service.notes()[0].lida).toBeFalse();
      expect(service.notes()[0].raw.status).toBe('OPEN');
    });
  });
});