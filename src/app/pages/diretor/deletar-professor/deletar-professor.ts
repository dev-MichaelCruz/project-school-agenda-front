import { Component, DestroyRef, OnInit, inject, signal, ViewChild, ElementRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { timeout, TimeoutError } from 'rxjs';

import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ListToolbar } from '../../../components/list-toolbar/list-toolbar';
import { DataFeedback } from '../../../components/data-feedback/data-feedback';
import { DATA_LOAD_TIMEOUT_MS, DataLoadState } from '../../../utils/data-load-state';
import { matchesSearch } from '../../../utils/search';

import { TeacherResponseDTO } from '../../../models/teacher.dto';
import { TeachersService } from '../../../services/teachers/teachers.service';
import { AccessibleModal } from '../../../directives/accessible-modal';
import { focusMainHeading } from '../../../utils/focus-management';
import {
  BootstrapModalLike,
  createBootstrapModal,
} from '../../../utils/bootstrap-modal';

@Component({
  selector: 'app-deletar-professor',
  standalone: true,
  imports: [CommonModule, ListToolbar, DataFeedback, AccessibleModal],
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

  toastVisivel = false;

  toastMensagem = '';
  erroExclusao = signal('');

  @ViewChild('modalDeleteProfessor')
  private modalElement!: ElementRef<HTMLElement>;

  private modalInstance: BootstrapModalLike | null = null;

  fecharMensagem(): void {
    this.toastVisivel = false;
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
    this.erroExclusao.set('');
    this.professorSelecionado = professor;

    if (!this.modalElement?.nativeElement) return;

    this.modalInstance ??= createBootstrapModal(this.modalElement.nativeElement);
    this.modalInstance?.show();
  }

  confirmarDelete(): void {
    if (!this.professorSelecionado) return;

    const nome = this.professorSelecionado.name;

    this.professorService.remove(this.professorSelecionado.teacherId).subscribe({
      next: () => {
        // O signal do service já sincroniza a lista localmente via tap.

        if (this.modalInstance) {
          this.modalInstance.hide();
        }

        this.toastMensagem = `O professor ${nome} foi deletado com sucesso`;

        this.toastVisivel = true;

      },

      error: (err: unknown) => {
        let mensagem = 'Erro ao deletar professor.';

        if (err instanceof HttpErrorResponse) {
          const body = err.error as unknown;
          if (typeof body === 'string') {
            mensagem = body;
          } else if (typeof body === 'object' && body !== null && typeof (body as Record<string, unknown>)['message'] === 'string') {
            mensagem = (body as Record<string, string>)['message'];
          }
        }

        this.erroExclusao.set(mensagem);
      },
    });
  }
}
