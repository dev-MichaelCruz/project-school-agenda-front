import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Note, NoteDTO } from '../../models/notes.dto';
import { Observable, map, tap } from 'rxjs';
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
 * Semântica consolidada (rodada 5): a escrita confirmada tem prioridade
 * sobre QUALQUER leitura cujo DTO não reflita o estado registrado — o DTO
 * divergente é reconciliado com a escrita (a resposta pode ser snapshot
 * antigo, obsoleta ou revertida). O registro é removido quando uma leitura
 * aplicada traz DTO já confirmatório (status igual ao registrado) ou quando
 * o cache é invalidado (clearCache / troca de sessão).
 */
interface ConfirmedWrite {
  readonly status: 'OPEN' | 'RESOLVED';
  readonly studentId: number | null;
}

@Injectable({ providedIn: 'root' })
export class NotesService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = api_service;

  /** Shared state via signals: the cache is synchronized between consumers. */
  private readonly _notes = signal<readonly Note[]>([]);

  readonly notes = this._notes.asReadonly();

  /** Aluno dono da lista atual do cache (isolamento de respostas). */
  private cachedStudentId: number | null = null;

  /**
   * Escritas confirmadas (PATCH com sucesso) pendentes de reconciliação
   * com o servidor. Campo PRIVADO da instância: o estado não vaza entre
   * instâncias/testes e a limpeza é um único ponto (clearCache).
   */
  private readonly confirmedWrites = new Map<number, ConfirmedWrite>();

  /** Dono de cada nota no cache: noteId → studentId da última resposta vista. */
  private readonly noteOwner = new Map<number, number>();

  /**
   * Geração do cache: incrementada a cada carga iniciada E a cada clearCache.
   * Leituras em voo capturam a geração no início; no momento da aplicação ao
   * cache, se a geração mudou (nova carga ou clearCache), a resposta é
   * obsoleta e não repopula o estado — sem nunca descarte respostas válidas
   * (o contador só é modificado por eventos reais, não por valor inicial).
   */
  private cacheGeneration = 0;

  /** Notes of a student. */
  list(studentId: number): Observable<Note[]> {
    const originToken = currentSessionToken();
    // Geração capturada no início da leitura: se mudar antes da aplicação
    // (nova carga ou clearCache), a resposta é obsoleta e descartada.
    const generation = ++this.cacheGeneration;

    return this.http.get<NoteDTO[]>(`${this.baseUrl}/notes/student/${studentId}`).pipe(
      discardIfStaleSession(originToken),
      map((list: NoteDTO[]) => list.map((item) => this.toNote(item))),
      // A posse das notas vem do DTO RESPOSTO (a resposta é a fonte da
      // verdade da posse) — registrada no momento da aplicação, nunca antes
      // de qualquer validação.
      tap((notes) => {
        // clearCache/troca de carga durante o voo torna esta geração
        // obsoleta: não repopula o cache limpo.
        if (generation !== this.cacheGeneration) return;

        this.cachedStudentId = studentId;
        for (const note of notes) {
          this.noteOwner.set(note.id, note.raw.studentId ?? studentId);
        }
      }),
      // Prioridade da escrita confirmada resolvida NO MOMENTO DA RESPOSTA:
      // leituras cujo DTO não reflete a escrita registrada são reconciliadas
      // com a escrita confirmada.
      map((notes) => notes.map((note) => this.applyConfirmedWrite(note))),
      tap((notes) => {
        if (generation !== this.cacheGeneration) return;
        this._notes.set(notes);
      }),
    );
  }

  /** Invalida o cache (logout / troca de usuário). */
  clearCache(): void {
    this.confirmedWrites.clear();
    this.cachedStudentId = null;
    this.noteOwner.clear();
    // Geração incrementada: leituras em voo iniciadas antes da invalidação
    // são descartadas na aplicação ao cache (guardas nos taps).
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
        // isolamento entre alunos.
        this.confirmedWrites.set(note.id, { status, studentId });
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
   * Aplica a prioridade de uma escrita confirmada sobre uma nota vinda de
   * uma leitura (GET). Semântica consolidada (rodada 5): a escrita vence
   * QUALQUER leitura cujo DTO não reflita o estado registrado — o DTO
   * divergente (snapshot antigo, obsoleto ou revertido) é reconciliado com
   * a escrita. O registro é removido quando a resposta já traz o DTO
   * confirmatório (status igual) ou quando o cache é invalidado.
   */
  private applyConfirmedWrite(note: Note): Note {
    const write = this.confirmedWrites.get(note.id);
    if (!write) return note;

    // Isolamento entre alunos: a escrita só é aplicada a uma resposta cujo
    // DTO pertence ao mesmo aluno da escrita. Sem studentId no DTO, a posse
    // é verificada pelo registro da resposta em noteOwner.
    const ownerFromDto = note.raw.studentId ?? null;
    if (write.studentId !== null) {
      if (ownerFromDto !== null && ownerFromDto !== write.studentId) return note;
      if (ownerFromDto === null && this.cachedStudentId !== null && this.cachedStudentId !== write.studentId) {
        return note;
      }
    }

    // A resposta já reflete a escrita confirmada: o registro cumpriu seu
    // papel e pode ser removido (evita crescimento indefinido do Map).
    if (note.raw.status === write.status) {
      this.confirmedWrites.delete(note.id);
      return note;
    }

    // DTO divergente da escrita confirmada: a escrita vence e é aplicada
    // sobre a resposta (a proteção persiste até uma confirmação do aluno
    // dono — semântica consolidada na rodada 5).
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