import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Note, NoteDTO } from '../../models/notes.dto';
import { Observable, defer, EMPTY, filter, map, tap } from 'rxjs';
import { api_service } from '../base-url';
import { currentSessionToken } from '../session-storage';
import { discardIfStaleSession } from '../current-session';

const NOTE_DEFAULT_TITLE = 'Anotação';
const NOTE_DEFAULT_TYPE = 'BEHAVIOR';

/**
 * Registro de escrita confirmada por anotação.
 *
 * Quando um PATCH (setStatus) chega com sucesso, o status é registrado aqui
 * (campo PRIVADO da instância do serviço — nada compartilhado entre
 * instâncias/testes) com duas âncoras de conciliação:
 *
 * - `studentId`: aluno dono da nota no momento da escrita (do DTO quando
 *   disponível). A escrita só é aplicada a respostas do mesmo aluno —
 *   isolamento entre alunos sem depender de posse pré-registrada.
 *
 * Semântica consolidada (rodada 7): a escrita confirmada prevalece apenas
 * sobre leituras iniciadas ANTES da confirmação (leitura obsoleta: a
 * revisão capturada no início da leitura é anterior à revisão da escrita).
 * Uma leitura iniciada APÓS a confirmação reflete o estado atual do
 * servidor e seu DTO é aceito mesmo quando diverge do estado local — sem
 * exigir leitura intermediária confirmatória. O critério de obsolescência
 * é temporal (revisão), não a igualdade entre os status.
 */
interface ConfirmedWrite {
  readonly status: 'OPEN' | 'RESOLVED';
  readonly studentId: number | null;
  /** Revisão da escrita (writeRevision) no momento da confirmação. */
  readonly revision: number;
}

@Injectable({ providedIn: 'root' })
export class NotesService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = api_service;

  /** Shared state via signals: the cache is synchronized between consumers. */
  private readonly _notes = signal<readonly Note[]>([]);

  readonly notes = this._notes.asReadonly();

  /**
   * Escritas confirmadas (PATCH com sucesso) pendentes de reconciliação
   * com o servidor. Campo PRIVADO da instância: o estado não vaza entre
   * instâncias/testes e a limpeza é um único ponto (clearCache).
   */
  private readonly confirmedWrites = new Map<number, ConfirmedWrite>();

  /**
   * Contador MONOTÔNICO de revisões de escrita confirmada. Incrementado a
   * cada PATCH com sucesso (a revisão é registrada na escrita confirmada
   * da anotação). Cada leitura HTTP captura sua revisão no início; a
   * reconciliação preserva o status local apenas quando a revisão da
   * escrita da anotação é posterior à revisão capturada pela leitura.
   */
  private writeRevision = 0;

  /**
   * Geração do cache: incrementada a cada carga INSCRITA (no momento da
   * inscrição do Observable, dentro do defer) E a cada clearCache. Leituras
   * em voo capturam a geração no início; no momento da aplicação ao cache,
   * se a geração mudou (nova carga ou clearCache), a resposta é obsoleta e
   * é INTERROMPIDA antes da emissão — sem nunca descarte respostas válidas
   * (o contador só é modificado por eventos reais, não por valor inicial).
   */
  private cacheGeneration = 0;

  /** Notes of a student. */
  list(studentId: number): Observable<Note[]> {
    // Contexto capturado na CHAMADA (contrato existente): token de sessão.
    // A GERAÇÃO e a REVISÃO de escrita são capturadas no momento da
    // INSCRIÇÃO (defer): chamar list() sem subscribe não tem efeito algum —
    // não incrementa a geração nem invalida leituras em voo — e cada
    // inscrição do mesmo Observable captura o estado vigente do seu próprio
    // momento de início.
    const originToken = currentSessionToken();

    return defer(() => {
      // Inscrição obsoleta de sessão anterior: a validação acontece ANTES
      // do incremento de cacheGeneration e da requisição — uma inscrição
      // tardia de uma sessão antiga não pode invalidar uma requisição
      // legítima da sessão atual. O Observable completa sem emitir next,
      // sem disparar HTTP e sem tocar no cache (não retorna of([]) nem
      // limpa nada). A troca de sessão DURANTE a requisição continua
      // protegida por discardIfStaleSession no pipeline.
      if (currentSessionToken() !== originToken) {
        return EMPTY;
      }

      // Geração capturada na INSCRIÇÃO: uma nova carga ou um clearCache
      // posteriores tornam esta leitura obsoleta (a resposta é interrompida
      // na entrada, sem efeitos colaterais).
      const generation = ++this.cacheGeneration;
      // Revisão de escrita capturada no início efetivo da leitura: leituras
      // respondidas com DTO divergente de uma escrita confirmada com revisão
      // posterior são obsoletas; leituras iniciadas após a confirmação
      // aceitam o estado do servidor (sem exigir leitura intermediária).
      const capturedRevision = this.writeRevision;

      return this.http.get<NoteDTO[]>(`${this.baseUrl}/notes/student/${studentId}`).pipe(
        discardIfStaleSession(originToken),
        // Geração verificada ANTES de qualquer efeito colateral: uma
        // resposta obsoleta é INTERROMPIDA aqui — não emite next para o
        // consumidor, não executa a reconciliação (que removeria entradas
        // de confirmedWrites) e não grava nada no cache (nem mesmo uma
        // lista vazia que apagasse as anotações atuais de outro aluno).
        // Um `return` dentro de um tap NÃO interromperia o pipeline RxJS;
        // por isso a descarte é via filter.
        filter(() => generation === this.cacheGeneration),
        map((list: NoteDTO[]) => list.map((item) => this.toNote(item))),
        map((notes) =>
          // A posse das notas vem do DTO RESPOSTO; o aluno da requisição é
          // o contexto de reconciliação (o studentId da própria resposta —
          // sem depender de estado global mutável para identificá-la).
          // Reconciliação temporal resolvida NO MOMENTO DA RESPOSTA:
          // somente a nota confirmada é ajustada e APENAS quando a escrita
          // foi confirmada DEPOIS do início desta leitura (leitura
          // obsoleta).
          notes.map((note) => this.applyConfirmedWrite(note, capturedRevision, studentId)),
        ),
        tap((notes) => {
          this._notes.set(notes);
        }),
      );
    });
  }

  /** Invalida o cache (logout / troca de usuário). */
  clearCache(): void {
    this.confirmedWrites.clear();
    // Metadados de revisão de escrita invalidados junto com o cache.
    this.writeRevision = 0;
    // Geração incrementada: leituras em voo iniciadas antes da invalidação
    // são descartadas na aplicação ao cache (guarda de geração no map).
    this.cacheGeneration++;
    this._notes.set([]);
  }

  /** Cria uma anotação para um aluno (com imagem opcional). */
  create(
    studentId: number,
    texto: string,
    visibleToResponsible: boolean,
    imagem?: File | null,
  ): Observable<void> {
    const formData = new FormData();
    formData.append('studentId', String(studentId));
    formData.append('title', NOTE_DEFAULT_TITLE);
    formData.append('content', texto);
    formData.append('type', NOTE_DEFAULT_TYPE);
    formData.append('visibleToResponsible', String(visibleToResponsible));

    if (imagem) {
      formData.append('images', imagem);
    }

    return this.http.post<void>(`${this.baseUrl}/notes`, formData);
  }

  /**
   * Atualiza o status de uma anotação (aberta/resolvida). A sincronização
   * do cache é RESPONSABILIDADE CENTRAL do serviço: em sucesso, o status é
   * aplicado imutavelmente ao signal local E registrado como escrita
   * confirmada (prioridade sobre leituras obsoletas em voo). O consumidor
   * não precisa — nem pode — remover a proteção: ela é resolvida pelo
   * próprio serviço quando uma leitura confirma/vence o registro ou o cache
   * é invalidado.
   *
   * Guardas de sessão: a sessão é capturada na ORIGEM da operação; se o
   * token mudou no momento da resposta (logout/troca de sessão), os efeitos
   * locais (registro e sincronização do cache) NÃO ocorrem — uma escrita de
   * sessão antiga nunca repopula o estado de outra sessão.
   */
  setStatus(note: NoteDTO, status: 'OPEN' | 'RESOLVED'): Observable<void> {
    const originToken = currentSessionToken();
    const studentId = note.studentId ?? null;

    return this.http.patch<void>(`${this.baseUrl}/notes/${note.id}`, {
      title: note.title,
      content: note.content,
      type: note.type,
      visibleToResponsible: note.visibleToResponsible,
      status,
    }).pipe(
      discardIfStaleSession(originToken),
      tap(() => {
        // Escrita confirmada: registrada com o dono da nota para
        // isolamento entre alunos e a revisão atual do contador — a base
        // temporal da reconciliação com leituras.
        this.writeRevision++;
        this.confirmedWrites.set(note.id, {
          status,
          studentId,
          revision: this.writeRevision,
        });
        // Sincronização centralizada do cache: o signal local reflete a
        // escrita de forma imutável, sem participação do componente.
        this.syncStatus(note.id, status);
      }),
    );
  }

  /**
   * Sincroniza o status de uma anotação no cache LOCAL de forma imutável.
   * Chamado centralmente pelo serviço no sucesso do `setStatus` (o
   * consumidor não precisa chamá-lo). Atualiza APENAS o signal — a proteção
   * de leituras obsoletas (confirmedWrites) NÃO é removida aqui: removê-la
   * neste ponto eliminaria a prioridade da escrita antes que uma GET
   * obsoleta em voo responda, desfazendo a escrita no cache. A remoção
   * pertence a `applyConfirmedWrite` (leitura que confirma ou vence o
   * registro) e a `clearCache` (invalidação total).
   */
  syncStatus(noteId: number, status: 'OPEN' | 'RESOLVED'): void {
    this._notes.update((notes) =>
      notes.map((note) =>
        note.id === noteId
          ? { ...note, lida: status === 'RESOLVED', raw: { ...note.raw, status } }
          : note,
      ),
    );
  }

  /**
   * Reconcilia uma nota vinda de uma leitura (GET) com a escrita confirmada
   * mais recente da mesma anotação. Semântica consolidada (rodada 7): o
   * critério é TEMPORAL, não a igualdade entre os status.
   *
   * - Escrita confirmada com revisão POSTERIOR à captura desta leitura
   *   (leitura iniciada antes da confirmação — obsoleta): o status local é
   *   preservado sobre o DTO divergente. O registro PERMANECE: é ele que
   *   protege outras leituras obsoletas em voo.
   * - Leitura iniciada após a confirmação (capturedRevision >= revisão da
   *   escrita): o estado retornado pelo servidor é aceito como atual,
   *   inclusive quando diverge do estado local (reversão legítima) — sem
   *   exigir leitura intermediária confirmatória. O registro é removido
   *   (evita crescimento indefinido do Map).
   */
  private applyConfirmedWrite(note: Note, capturedRevision: number, readStudentId: number): Note {
    const write = this.confirmedWrites.get(note.id);
    if (!write) return note;

    // Isolamento entre alunos: a escrita só é aplicada a uma resposta cujo
    // DTO pertence ao mesmo aluno da escrita. O aluno da REQUISIÇÃO em curso
    // (contexto da leitura) é a fonte do isolamento quando o DTO não traz
    // studentId — sem depender de estado global mutável.
    const ownerFromDto = note.raw.studentId ?? null;
    if (write.studentId !== null) {
      if (ownerFromDto !== null && ownerFromDto !== write.studentId) return note;
      if (ownerFromDto === null && readStudentId !== write.studentId) return note;
    }

    // Leitura iniciada APÓS a confirmação: reflete o estado atual do
    // servidor. O registro cumpriu seu papel e é removido, aceitando o DTO
    // mesmo quando divergente.
    if (capturedRevision >= write.revision) {
      this.confirmedWrites.delete(note.id);
      return note;
    }

    // Leitura obsoleta (iniciada antes da confirmação) com DTO divergente:
    // a escrita confirmada vence e é aplicada sobre a resposta.
    return { ...note, lida: write.status === 'RESOLVED', raw: { ...note.raw, status: write.status } };
  }

  /** Ponto único de conversão DTO → model do app. */
  private toNote(dto: NoteDTO): Note {
    return {
      id: dto.id,
      data: new Date(dto.createdAt).toLocaleDateString('pt-BR'),
      texto: dto.content,
      lida: dto.status === 'RESOLVED',
      visivelTutores: dto.visibleToResponsible,
      authorName: dto.authorName,
      authorRole: dto.authorRole,
      imagens: dto.images?.map((img) => img.url) ?? [],
      raw: dto,
    };
  }
}