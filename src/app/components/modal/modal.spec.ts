import { Component, provideZonelessChangeDetection, signal, ViewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ConfirmModal } from './confirm-modal';
import { StatusModal } from './status-modal';
import { beginModalClosing, BootstrapGlobal } from '../../utils/bootstrap-modal';

/**
 * Testes de coordenação entre os modais compartilhados (ConfirmModal e
 * StatusModal), usando um fake do Bootstrap que grava a ORDEM das chamadas
 * show/hide. Cobre a sequência real "confirmar exclusão → fechar → abrir
 * modal de sucesso" e o cancelamento de aberturas agendadas na destruição.
 */
describe('Modais compartilhados — sequência real', () => {
  let calls: string[];

  /** Registro global do fake Bootstrap: grava a ordem das operações. */
  function installFakeBootstrap(): void {
    calls = [];
    class FakeModal {
      show(): void { calls.push('show'); }
      hide(): void { calls.push('hide'); }
      dispose(): void { calls.push('dispose'); }
      on(): void { /* eventos são simulados via dispatch no elemento */ }
      off(): void { /*idem*/ }
    }
    (globalThis as { bootstrap?: unknown }).bootstrap = { Modal: FakeModal } as unknown as BootstrapGlobal;
  }

  afterEach(() => {
    delete (globalThis as { bootstrap?: unknown }).bootstrap;
  });

  describe('sequência confirmar → sucesso em gerenciar-turmas', () => {
    let fixture: ComponentFixture<HostComponent>;

    @Component({
      imports: [ConfirmModal, StatusModal],
      template: `
        <app-confirm-modal #confirm [pending]="pending()">Fechar o registro?</app-confirm-modal>
        <app-status-modal #status />
      `,
    })
    class HostComponent {
      pending = () => false;

      // Views dos modais expostas para o teste buscar as instâncias.
      @ViewChild('confirm', { static: true }) confirm?: ConfirmModal;
      @ViewChild('status', { static: true }) status?: StatusModal;
    }

    beforeEach(async () => {
      await TestBed.configureTestingModule({
        imports: [HostComponent],
        providers: [provideZonelessChangeDetection()],
      }).compileComponents();

      installFakeBootstrap();
      fixture = TestBed.createComponent(HostComponent);
      fixture.detectChanges();
    });

    it('deve abrir, fechar e reabrir respeitando hide → hidden → show (em ordem)', () => {
      const host = fixture.nativeElement as HTMLElement;
      const confirmElement = host.querySelector('app-confirm-modal .modal') as HTMLElement;

      const hostComponent = fixture.componentInstance;
      const confirmModal = hostComponent.confirm as ConfirmModal;
      const statusModal = hostComponent.status as StatusModal;

      // 1) Abre a confirmação (nenhum modal fechando → show imediato).
      confirmModal.open();
      expect(calls).toEqual(['show']);
      expect(confirmModal.visivel()).toBeTrue();

      // 2) close() dispara hide.bs.modal → o serial marca o fechamento
      //    como pendente; hidden.bs.modal sincroniza a visibilidade e
      //    libera a fila.
      confirmModal.close();
      confirmElement.dispatchEvent(new Event('hide.bs.modal'));
      expect(calls).toEqual(['show', 'hide']);

      statusModal.open('Sucesso', 'Registro excluído.');
      // Abertura ADIADA: o modal de sucesso ainda não mostrou enquanto a
      // confirmação não concluiu o ciclo de fechamento.
      expect(calls).toEqual(['show', 'hide']);
      expect(statusModal.visivel()).toBeFalse();

      confirmElement.dispatchEvent(new Event('hidden.bs.modal'));
      // Agora a fila é liberada e o modal de sucesso mostra.
      expect(calls).toEqual(['show', 'hide', 'show']);
      expect(statusModal.visivel()).toBeTrue();
    });

    it('deve cancelar a abertura agendada quando o componente é destruído', () => {
      const confirmElement = (fixture.nativeElement as HTMLElement)
        .querySelector('app-confirm-modal .modal') as HTMLElement;

      const hostComponent = fixture.componentInstance;
      const confirmModal = hostComponent.confirm as ConfirmModal;

      // Outro modal em fechamento → a abertura do confirm é agendada.
      const otherElement = (fixture.nativeElement as HTMLElement)
        .querySelector('app-status-modal .modal') as HTMLElement;
      beginModalClosing(otherElement);

      confirmModal.open();
      expect(calls).toEqual([]);

      // Destruição com abertura agendada: o show NUNCA pode executar depois.
      fixture.destroy();
      confirmElement.dispatchEvent(new Event('hide.bs.modal'));
      otherElement.dispatchEvent(new Event('hidden.bs.modal'));
      expect(calls).not.toContain('show');
    });
  });

  describe('fechamento programático autorizado após exclusão', () => {
    let fixture: ComponentFixture<HostComponent>;

    @Component({
      imports: [ConfirmModal, StatusModal],
      template: `
        <app-confirm-modal #confirm [pending]="pending()" [erro]="erro()" (confirmed)="confirmar()">
          Fechar o registro?
        </app-confirm-modal>
        <app-status-modal #status />
      `,
    })
    class HostComponent {
      readonly pend = signal(false);
      readonly erroSignal = signal('');

      pending = () => this.pend();
      erro = () => this.erroSignal();

      @ViewChild('confirm', { static: true }) confirm?: ConfirmModal;
      @ViewChild('status', { static: true }) status?: StatusModal;

      confirmar(): void {
        // Simula o pai: marca pendente e dispara a "resposta HTTP".
        this.pend.set(true);
      }
    }

    beforeEach(async () => {
      await TestBed.configureTestingModule({
        imports: [HostComponent],
        providers: [provideZonelessChangeDetection()],
      }).compileComponents();

      installFakeBootstrap();
      fixture = TestBed.createComponent(HostComponent);
      fixture.detectChanges();
    });

    it('deve fechar após sucesso: pending=false e close() no mesmo tick síncrono', () => {
      const host = fixture.nativeElement as HTMLElement;
      const confirmElement = host.querySelector('app-confirm-modal .modal') as HTMLElement;
      const statusElement = host.querySelector('app-status-modal .modal') as HTMLElement;

      const hostComponent = fixture.componentInstance;
      const confirmModal = hostComponent.confirm as ConfirmModal;
      const statusModal = hostComponent.status as StatusModal;

      // Abre com pending=false (fluxo real: pai chama open() sem exclusão).
      confirmModal.open();
      expect(calls).toEqual(['show']);

      // Usuário confirma → pai marca pending=true e roda detectChanges
      // (reproduz o estado durante a requisição HTTP pendente).
      hostComponent.confirmar();
      fixture.detectChanges();
      expect(confirmModal.pending()).toBeTrue();

      // Resposta HTTP bem-sucedida: pai define pending=false e chama
      // close() IMEDIATAMENTE — o novo valor do input ainda não propagou
      // dentro do mesmo tick. O close() NÃO pode ser bloqueado.
      hostComponent.pend.set(false);
      confirmModal.close();
      expect(calls).toEqual(['show', 'hide']);

      // Ciclo de fechamento real do Bootstrap.
      confirmElement.dispatchEvent(new Event('hide.bs.modal'));
      confirmElement.dispatchEvent(new Event('hidden.bs.modal'));
      expect(confirmModal.visivel()).toBeFalse();

      // Modal de sucesso abre depois (após hidden da confirmação).
      statusModal.open('Sucesso', 'Registro excluído.');
      expect(calls).toEqual(['show', 'hide', 'show']);
      expect(statusModal.visivel()).toBeTrue();
      void statusElement;
    });

    it('deve manter a confirmação aberta com mensagem após erro HTTP', () => {
      const hostComponent = fixture.componentInstance;
      const confirmModal = hostComponent.confirm as ConfirmModal;

      confirmModal.open();
      hostComponent.confirmar();
      fixture.detectChanges();

      // Resposta de erro: pai limpa pending e EXIBE a mensagem — o modal
      // permanece aberto (o pai não chama close() no erro).
      hostComponent.pend.set(false);
      hostComponent.erroSignal.set('Não foi possível excluir. Tente novamente.');
      fixture.detectChanges();

      expect(confirmModal.visivel()).toBeTrue();
      expect(calls).toEqual(['show']);
      expect(confirmModal.erro()).toBe('Não foi possível excluir. Tente novamente.');
    });
  });
});