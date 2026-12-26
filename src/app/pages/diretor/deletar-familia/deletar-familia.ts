import { Component, DestroyRef, OnInit, inject, signal, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { timeout, TimeoutError } from 'rxjs';

import { CommonModule } from '@angular/common';
import { ListToolbar } from '../../../components/list-toolbar/list-toolbar';
import { DataFeedback } from '../../../components/data-feedback/data-feedback';
import { DATA_LOAD_TIMEOUT_MS, DataLoadState } from '../../../utils/data-load-state';
import { matchesSearch } from '../../../utils/search';

import { FamilyService } from '../../../services/family/family.service';

import { FamilyResponseDTO } from '../../../models/family.dto';
import { ConfirmModal } from '../../../components/modal/confirm-modal';
import { focusMainHeading } from '../../../utils/focus-management';
import { extractErrorMessage } from '../../../utils/http-error';

@Component({
  selector: 'app-deletar-familia',
  standalone: true,
  imports: [CommonModule, ListToolbar, DataFeedback, ConfirmModal],
  templateUrl: './deletar-familia.html',
  styleUrl: './deletar-familia.scss',
})
export class DeletarFamilia implements OnInit {
  private readonly familyService = inject(FamilyService);
  private readonly destroyRef = inject(DestroyRef);

  estadoDados = signal<DataLoadState>('idle');

  /** Fonte única da verdade: o signal exposto pelo service. */
  familias = this.familyService.families;
  busca = '';

  get familiasFiltradas(): FamilyResponseDTO[] {
    return this.familias().filter((familia) => matchesSearch(familia.name, this.busca));
  }

  familiaSelecionada: FamilyResponseDTO | null = null;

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
    this.carregarFamilias();
  }

  carregarFamilias(): void {
    if (this.estadoDados() === 'loading') return;

    this.estadoDados.set('loading');

    this.familyService.list().pipe(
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

  abrirModal(familia: FamilyResponseDTO): void {
    // Bloqueia abrir uma nova confirmação enquanto uma exclusão está
    // pendente: evita que a resposta da exclusão de A atue no modal de B.
    if (this.excluindo()) return;

    this.erroExclusao.set('');
    this.familiaSelecionada = familia;
    this.confirmModal?.open();
  }

  confirmarDelete(): void {
    if (!this.familiaSelecionada || this.excluindo()) return;

    this.excluindo.set(true);

    const nome = this.familiaSelecionada.name;

    const responsibleId = this.familiaSelecionada.responsibleId;

    this.familyService
      .remove(responsibleId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.excluindo.set(false);

          // O signal do service já sincroniza a lista localmente via tap.
          this.confirmModal?.close();

          this.toastMensagem.set(`${nome} foi deletada com sucesso`);

          this.toastVisivel.set(true);

          focusMainHeading();
        },

        error: (err: unknown) => {
          this.excluindo.set(false);
          this.erroExclusao.set(
            extractErrorMessage(err, 'Não foi possível excluir a família. Tente novamente.'),
          );
        },
      });
  }
}
