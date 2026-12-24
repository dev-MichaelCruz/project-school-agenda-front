import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Note, NoteDTO } from '../../models/notes.dto';
import { Observable, map, tap } from 'rxjs';
import { api_service } from '../base-url';
import { currentSessionToken } from '../session-storage';
import { discardIfStaleSession } from '../current-session';

const NOTE_DEFAULT_TITLE = 'Anotação';
const NOTE_DEFAULT_TYPE = 'BEHAVIOR';

@Injectable({ providedIn: 'root' })
export class NotesService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = api_service;

  /** Shared state via signals: the cache is synchronized between consumers. */
  private readonly _notes = signal<readonly Note[]>([]);

  readonly notes = this._notes.asReadonly();

  /** Notes of a student. */
  list(studentId: number): Observable<Note[]> {
    const originToken = currentSessionToken();
    return this.http.get<NoteDTO[]>(`${this.baseUrl}/notes/student/${studentId}`).pipe(
      discardIfStaleSession(originToken),
      map((list: NoteDTO[]) => list.map((item) => this.toNote(item))),
      tap((notes) => this._notes.set(notes)),
    );
  }

  /** Invalida o cache (logout / troca de usuário). */
  clearCache(): void {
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

  /** Atualiza o status de uma anotação (aberta/resolvida). */
  setStatus(note: NoteDTO, status: 'OPEN' | 'RESOLVED'): Observable<void> {
    return this.http.patch<void>(`${this.baseUrl}/notes/${note.id}`, {
      title: note.title,
      content: note.content,
      type: note.type,
      visibleToResponsible: note.visibleToResponsible,
      status,
    });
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