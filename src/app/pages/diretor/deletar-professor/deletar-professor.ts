import { Component, DestroyRef, OnInit, inject, signal, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { timeout, TimeoutError } from 'rxjs';

import { CommonModule } from '@angular/common';
import { ListToolbar } from '../../../components/list-toolbar/list-toolbar';
import { DataFeedback } from '../../../components/data-feedback/data-feedback';
import { DATA_LOAD_TIMEOUT_MS, DataLoadState } from '../../../utils/data-load-state';
import { matchesSearch } from '../../../utils/search';

import { TeacherResponseDTO } from '../../../models/teacher.dto';
import { TeachersService } from '../../../services/teachers/teachers.service';
import { ConfirmModal } from '../../../components/modal/confirm-modal';
import { focusMainHeading } from '../../../utils/focus-management';
import { extractErrorMessage } from '../../../utils/http-error';

@Component({
  selector: 'app-deletar-professor',
  standalone: true,
  imports: [CommonModule, ListToolbar, DataFeedback, ConfirmModal],
  templateUrl: './deletar-professor.html',
  styleUrl: './deletar-professor.scss',
})
export class DeletarProfessor implements OnInit {
  private readonly professorService = inject(TeachersService);
  private readonly destroyRef = inject(DestroyRef);

  estadoDados = signal<DataLoadState>('idle');

  /** Fonte única da verdade: o signal exposto pelo service. */
  professores = this.professorService.teachers;
  busca = '';

  get professoresFiltrados(): TeacherResponseDTO[] {
    return this.professores().filter((professor) => matchesSearch(professor.name, this.busca));
  }

  professorSelecionado: TeacherResponseDTO | null = null;

  readonly toastVisivel = signal(false);

  readonly toastMensagem = signal('');
  erroExclusao = signal('');

  /** Bloqueia exclusões duplicadas enquanto a requisição está pendente. */
  readonly excluindo = signal(false);

  @ViewChild('confirmModal', { static: true })
  readonly confirmModal?: ConfirmModal;

  fecharMensagem(): void {
    this.toastVisivel.set(false);
    focusMainHeading();
  }

  ngOnInit(): void {
    this.carregarProfessores();
  }

  carregarProfessores(): void {
    if (this.estadoDados() === 'loading') return;

    this.estadoDados.set('loading');

    this.professorService.list().pipe(
      timeout(DATA_LOAD_TIMEOUT_MS),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        // O signal do service já foi atualizado pelo tap; aqui só o estado da tela.
        this.estadoDados.set('loaded');
      },

      error: (err: unknown) => {
        this.estadoDados.set(err instanceof TimeoutError ? 'timeout' : 'error');
      },
    });
  }

  abrirModal(professor: TeacherResponseDTO): void {
    // Bloqueia abrir uma nova confirmação enquanto uma exclusão está
    // pendente: evita que a resposta da exclusão de A atue no modal de B.
    if (this.excluindo()) return;

    this.erroExclusao.set('');
    this.professorSelecionado = professor;
    this.confirmModal?.open();
  }

  confirmarDelete(): void {
    if (!this.professorSelecionado || this.excluindo()) return;

    this.excluindo.set(true);

    const nome = this.professorSelecionado.name;

    this.professorService
      .remove(this.professorSelecionado.teacherId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.excluindo.set(false);

          // O signal do service já sincroniza a lista localmente via tap.
          this.confirmModal?.close();

          this.toastMensagem.set(`O professor ${nome} foi deletado com sucesso`);

          this.toastVisivel.set(true);

          focusMainHeading();
        },

        error: (err: unknown) => {
          this.excluindo.set(false);
          this.erroExclusao.set(extractErrorMessage(err, 'Erro ao deletar professor.'));
        },
      });
  }
}
