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
 * e o cache é sincronizado. Uma GET obsoleta (iniciada antes da escrita)
 * nunca pode desfazer localmente uma escrita confirmada pelo servidor: ao
 * APLICAR a resposta ao cache (no momento da resposta, não da emissão), a
 * entrada registrada tem prioridade sobre o dado antigo do DTO.
 *
 * As entradas acumulam-se por anotação e são removidas apenas quando uma
 * leitura aplicada ao cache confirma o status registrado (a resposta já
 * reflete a escrita ou o servidor revertido), ou quando o cache é
 * invalidado (clearCache / troca de sessão).
 */
const confirmedWrites = new Map<number, 'OPEN' | 'RESOLVED'>();

@Injectable({ providedIn: 'root' })
export class NotesService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = api_service;

  /** Shared state via signals: the cache is synchronized between consumers. */
  private readonly _notes = signal<readonly Note[]>([]);

  readonly notes = this._notes.asReadonly();

/** Aluno dono da lista atual do cache (isolamento de respostas). */
  private cachedStudentId: number | null = null;

  /** Rastreia o aluno dono de cada nota carregada (isolamento entre alunos). */
  private readonly noteOwner = new Map<number, number>();

  /** Notes of a student. */
  list(studentId: number): Observable<Note[]> {
    const originToken = currentSessionToken();
    return this.http.get<NoteDTO[]>(`${this.baseUrl}/notes/student/${studentId}`).pipe(
      discardIfStaleSession(originToken),
      map((list: NoteDTO[]) => list.map((item) => this.toNote(item))),
      // Registra o aluno desta resposta e a posse das notas ANTES de resolver
      // a prioridade da escrita confirmada, para que applyConfirmedWrite
      // saiba se a entrada do Map pertence ao aluno desta resposta
      // (isolamento entre alunos).
      tap((notes) => {
        this.cachedStudentId = studentId;
        for (const note of notes) {
          this.noteOwner.set(note.id, studentId);
        }
      }),
      // Prioridade da escrita confirmada resolvida NO MOMENTO DA RESPOSTA:
      // um PATCH confirmado durante o voo desta GET (ou antes dela responder)
      // mantém seu status mesmo se o DTO veio com o estado antigo.
      map((notes) => notes.map((note) => this.applyConfirmedWrite(note))),
      tap((notes) => this._notes.set(notes)),
    );
  }

  /** Invalida o cache (logout / troca de usuário). */
  clearCache(): void {
    confirmedWrites.clear();
    this.cachedStudentId = null;
    this.noteOwner.clear();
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
   * Atualiza o status de uma anotação (aberta/resolvida). Em sucesso,
   * registra a escrita confirmada (prioridade sobre leituras obsoletas em
   * voo) — o consumidor decide quando e como sincronizar o cache.
   */
  setStatus(note: NoteDTO, status: 'OPEN' | 'RESOLVED'): Observable<void> {
    return this.http.patch<void>(`${this.baseUrl}/notes/${note.id}`, {
      title: note.title,
      content: note.content,
      type: note.type,
      visibleToResponsible: note.visibleToResponsible,
      status,
    }).pipe(
      tap(() => {
        // Registro no sucesso do PATCH: uma leitura obsoleta que responder
        // em seguida não desfaz esta escrita no cache (applyConfirmedWrite).
        confirmedWrites.set(note.id, status);
      }),
    );
  }

  /**
   * Sincroniza o status de uma anotação no cache LOCAL de forma imutável.
   * Usado após uma escrita bem-sucedida para que a lista reflita o novo
   * estado mesmo sem recarregar do servidor — a escrita não é cancelada
   * quando o usuário fecha o detalhe, então o cache precisa acompanhar.
   */
  syncStatus(noteId: number, status: 'OPEN' | 'RESOLVED'): void {
    this._notes.update((notes) =>
      notes.map((note) =>
        note.id === noteId
          ? { ...note, lida: status === 'RESOLVED', raw: { ...note.raw, status } }
          : note,
      ),
    );
    // Se a lista em cache pertence ao aluno dono desta escrita, a entrada
    // confirmada foi satisfeita — pode ser removida. Para outro aluno, a
    // entrada permanece: uma GET obsoleta daquele aluno ainda precisa dela.
    const confirmed = confirmedWrites.get(noteId);
    if (confirmed === status) confirmedWrites.delete(noteId);
  }

  /**
   * Aplica a prioridade de uma escrita confirmada sobre uma nota vinda de
   * uma leitura (GET). Se há registro de escrita confirmada para a nota e a
   * nota pertence ao aluno da lista em cache, o status registrado vence o
   * DTO — uma resposta obsoleta nunca desfaz localmente uma escrita
   * confirmada pelo servidor. A posse é registrada em noteOwner antes desta
   * chamada, então a verificação usa o estado já atualizado.
   */
  private applyConfirmedWrite(note: Note): Note {
    const status = confirmedWrites.get(note.id);
    if (!status) return note;

    // Isolamento entre alunos: só aplica a entrada confirmada se a nota
    // pertence ao aluno cujo GET está respondendo agora.
    if (this.noteOwner.get(note.id) !== this.cachedStudentId) {
      return note;
    }

    // A resposta já reflete a escrita confirmada: o registro cumpriu seu
    // papel e pode ser removido (evita crescimento indefinido do Map).
    if (note.raw.status === status) {
      confirmedWrites.delete(note.id);
      return note;
    }

    return { ...note, lida: status === 'RESOLVED', raw: { ...note.raw, status } };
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