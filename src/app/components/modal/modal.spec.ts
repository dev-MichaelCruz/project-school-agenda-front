import { Component, provideZonelessChangeDetection, signal, ViewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ConfirmModal } from './confirm-modal';
import { StatusModal } from './status-modal';
import { beginModalClosing, BootstrapGlobal, resetClosingSerial } from '../../utils/bootstrap-modal';

/**
 * Testes de coordenação entre os modais compartilhados (ConfirmModal e
 * StatusModal), usando um fake do Bootstrap REALISTA: o hide() dispara um
 * evento hide.bs.modal CANCELÁVEL no elemento e só emite hidden.bs.modal
 * se o evento não foi cancelado (defaultPrevented === false) — exatamente
 * como o Bootstrap real. Assim, testes que verificam fechamento autorizado
 * (close programático) vs bloqueado (tentativa do usuário durante pending)
 * não geram falsos positivos: o hidden nunca é disparado manualmente.
 */
describe('Modais compartilhados — sequência real', () => {
  let calls: string[];

  /**
   * Instala o fake Bootstrap realista no globalThis. O hide() dispara
   * hide.bs.modal cancelável no elemento do modal; hidden.bs.modal só é
   * emitido se o evento não foi cancelado (defaultPrevented === false).
   */
  function installFakeBootstrap(): void {
    calls = [];
    class FakeModal {
      private readonly element: HTMLElement;
      constructor(element: HTMLElement) {
        this.element = element;
      }
      show(): void { calls.push('show'); }
      hide(): void {
        calls.push('hide');
        // Bootstrap real: dispara hide.bs.modal CANCELÁVEL no elemento.
        const evt = new Event('hide.bs.modal', { cancelable: true, bubbles: true });
        this.element.dispatchEvent(evt);
        // Só emite hidden se o hide NÃO foi cancelado.
        if (!evt.defaultPrevented) {
          this.element.dispatchEvent(new Event('hidden.bs.modal', { bubbles: true }));
        }
      }
      dispose(): void { calls.push('dispose'); }
      on(): void { /* eventos são simulados via dispatch no elemento */ }
      off(): void { /*idem*/ }
    }
    (globalThis as { bootstrap?: unknown }).bootstrap = { Modal: FakeModal } as unknown as BootstrapGlobal;
  }

  afterEach(() => {
    delete (globalThis as { bootstrap?: unknown }).bootstrap;
    // O closingSerial é singleton de módulo: reset evita que um fechamento
    // pendente de um teste teste contamine os seguintes (fila de abertura).
    resetClosingSerial();
  });

  describe('sequenciamento com fechamento assíncrono controlado pelo teste', () => {
    /**
     * Fake Bootstrap ASSÍNCRONO: o hide() dispara hide.bs.modal cancelável e
     * NUNCA emite hidden.bs.modal automaticamente — o teste controla quando
     * o hidden chega (como uma animação real com duração). É este fake que
     * expõe a regressão de sequenciamento: com ele, o fechamento autorizado
     * precisa entrar na coordenação (beginModalClosing) para que o modal
     * sucessor aguarde o hidden do anterior.
     */
    function installAsyncFakeBootstrap(): void {
      calls = [];
      class AsyncFakeModal {
        private readonly element: HTMLElement;
        constructor(element: HTMLElement) {
          this.element = element;
        }
        show(): void { calls.push('show'); }
        hide(): void {
          calls.push('hide');
          const evt = new Event('hide.bs.modal', { cancelable: true, bubbles: true });
          this.element.dispatchEvent(evt);
          // Assíncrono: hidden NUNCA é emitido automaticamente — o teste o
          // dispara manualmente via element.dispatchEvent.
        }
        dispose(): void { calls.push('dispose'); }
        on(): void { /* eventos são simulados via dispatch no elemento */ }
        off(): void { /*idem*/ }
      }
      (globalThis as { bootstrap?: unknown }).bootstrap = { Modal: AsyncFakeModal } as unknown as BootstrapGlobal;
    }

    let fixture: ComponentFixture<HostComponent>;

    @Component({
      imports: [ConfirmModal, StatusModal],
      template: `
        <app-confirm-modal #confirm [pending]="pending()">Fechar o registro?</app-confirm-modal>
        <app-status-modal #status />
      `,
    })
    class HostComponent {
      readonly pend = signal(false);
      pending = () => this.pend();

      @ViewChild('confirm', { static: true }) confirm?: ConfirmModal;
      @ViewChild('status', { static: true }) status?: StatusModal;
    }

    beforeEach(async () => {
      await TestBed.configureTestingModule({
        imports: [HostComponent],
        providers: [provideZonelessChangeDetection()],
      }).compileComponents();

      installAsyncFakeBootstrap();
      fixture = TestBed.createComponent(HostComponent);
      fixture.detectChanges();
    });

    it('fechamento autorizado assíncrono: status.show só após hidden.bs.modal da confirmação', () => {
      const confirmElement = (fixture.nativeElement as HTMLElement)
        .querySelector('app-confirm-modal .modal.fade') as HTMLElement;
      const hostComponent = fixture.componentInstance;
      const confirmModal = hostComponent.confirm as ConfirmModal;
      const statusModal = hostComponent.status as StatusModal;

      // 1) confirm.show
      confirmModal.open();
      expect(calls).toEqual(['show']);

      // 2) confirm.hide — close() programático AUTORIZADO (sem pending:
      //    o bloqueio de pending não se aplica aqui; a autorização é o que
      //    o close() sempre coloca).
      hostComponent.pend.set(true);
      fixture.detectChanges();
      hostComponent.pend.set(false);
      confirmModal.close();
      expect(calls).toEqual(['show', 'hide']);

      // 3) O fake assíncrono NÃO emitiu hidden. O fechamento autorizado deve
      //    ter entrado na coordenação (serial pendente): o modal de sucesso
      //    NÃO pode abrir ainda.
      statusModal.open('Sucesso', 'Registro excluído.');
      expect(calls).toEqual(['show', 'hide']);
      expect(statusModal.visivel()).toBeFalse();

      // 4) hidden.bs.modal da confirmação chega: SÓ AGORA o sucesso abre.
      confirmElement.dispatchEvent(new Event('hidden.bs.modal', { bubbles: true }));
      expect(calls).toEqual(['show', 'hide', 'show']);
      expect(statusModal.visivel()).toBeTrue();
    });

    it('fechamento prolongado (400ms sem hidden): o modal de sucesso permanece fechado e abre exatamente uma vez no hidden', () => {
      jasmine.clock().install();
      try {
        const confirmElement = (fixture.nativeElement as HTMLElement)
          .querySelector('app-confirm-modal .modal.fade') as HTMLElement;
        const hostComponent = fixture.componentInstance;
        const confirmModal = hostComponent.confirm as ConfirmModal;
        const statusModal = hostComponent.status as StatusModal;

        // 1) Abrir confirmação.
        confirmModal.open();
        expect(calls).toEqual(['show']);

        // 2) Solicitar fechamento autorizado.
        confirmModal.close();
        expect(calls).toEqual(['show', 'hide']);

        // 3) Emitir hide.bs.modal (início da serial de fechamento).
        confirmElement.dispatchEvent(new Event('hide.bs.modal', { cancelable: true, bubbles: true }));

        // 4) Solicitar abertura do modal de sucesso (fica agendada).
        statusModal.open('Sucesso', 'Registro excluído.');

        // 5) Aguardar 400ms SEM emitir hidden.bs.modal: o decurso do tempo
        //    não autoriza a abertura (animação prolongada do Bootstrap).
        jasmine.clock().tick(400);
        expect(calls).toEqual(['show', 'hide']);
        expect(statusModal.visivel()).toBeFalse();

        // 7) Emitir hidden.bs.modal da confirmação.
        confirmElement.dispatchEvent(new Event('hidden.bs.modal', { bubbles: true }));

        // 8) O modal de sucesso abre EXATAMENTE UMA VEZ.
        expect(calls).toEqual(['show', 'hide', 'show']);
        expect(statusModal.visivel()).toBeTrue();

        // Tempo adicional não reexecuta a abertura.
        jasmine.clock().tick(1000);
        expect(calls).toEqual(['show', 'hide', 'show']);
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('animação de 1000ms sem hidden: abertura sucessora retida até o hidden do modal anterior', () => {
      jasmine.clock().install();
      try {
        const confirmElement = (fixture.nativeElement as HTMLElement)
          .querySelector('app-confirm-modal .modal.fade') as HTMLElement;
        const hostComponent = fixture.componentInstance;
        const confirmModal = hostComponent.confirm as ConfirmModal;
        const statusModal = hostComponent.status as StatusModal;

        confirmModal.open();
        confirmModal.close();
        confirmElement.dispatchEvent(new Event('hide.bs.modal', { cancelable: true, bubbles: true }));
        statusModal.open('Sucesso', 'Registro excluído.');

        // Animação longa: 400ms + 1000ms sem hidden não liberam a fila.
        jasmine.clock().tick(400);
        jasmine.clock().tick(1000);
        expect(calls).toEqual(['show', 'hide']);
        expect(statusModal.visivel()).toBeFalse();

        // hidden chega: abertura única e imediata.
        confirmElement.dispatchEvent(new Event('hidden.bs.modal', { bubbles: true }));
        expect(calls).toEqual(['show', 'hide', 'show']);
        expect(statusModal.visivel()).toBeTrue();
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('destruição do componente DURANTE o fechamento (antes do hidden): sem erro, rolagem restaurada e modal posterior abre', () => {
      jasmine.clock().install();
      try {
        const confirmElement = (fixture.nativeElement as HTMLElement)
          .querySelector('app-confirm-modal .modal.fade') as HTMLElement;
        const hostComponent = fixture.componentInstance;
        const confirmModal = hostComponent.confirm as ConfirmModal;
        const statusModal = hostComponent.status as StatusModal;

        // Estado de body com bloqueio de rolagem, como o Bootstrap real
        // produz ao abrir um modal (classe modal-open + backdrop).
        document.body.classList.add('modal-open');
        const backdrop = document.createElement('div');
        backdrop.className = 'modal-backdrop fade show';
        document.body.appendChild(backdrop);

        // 1) Abrir e 2) iniciar o fechamento autorizado (hide.bs.modal →
        //    serial de fechamento pendente; o fake assíncrono NÃO emite o
        //    hidden — a transição do Bootstrap está em andamento).
        confirmModal.open();
        hostComponent.pend.set(true);
        fixture.detectChanges();
        hostComponent.pend.set(false);
        confirmModal.close();
        confirmElement.dispatchEvent(new Event('hide.bs.modal', { cancelable: true, bubbles: true }));
        expect(calls).toEqual(['show', 'hide']);

        // 3) Abertura do modal posterior agendada durante o fechamento.
        statusModal.open('Sucesso', 'Registro excluído.');

        // 4) Regressão (pendência 2): o Angular DESTRÓI o componente no
        //    meio da transição — antes do hidden.bs.modal. O dispose
        //    coordenado com o ciclo de vida não pode lançar exceção e deve
        //    limpar os recursos do body (rolagem restaurada).
        expect(() => fixture.destroy()).not.toThrow();
        expect(document.body.classList.contains('modal-open')).toBeFalse();
        expect(document.querySelector('.modal-backdrop')).toBeNull();

        // 5) A destruição recuperou a fila: o modal posterior abre — uma
        //    única vez.
        expect(calls.filter((c) => c === 'show').length).toBe(2);
        expect(statusModal.visivel()).toBeTrue();

        // Cleanup do estado de body para os próximos testes.
        document.body.classList.remove('modal-open');
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('tentativa de fechamento do usuário cancelada durante pending não segura a fila', () => {
      const confirmElement = (fixture.nativeElement as HTMLElement)
        .querySelector('app-confirm-modal .modal.fade') as HTMLElement;
      const hostComponent = fixture.componentInstance;
      const confirmModal = hostComponent.confirm as ConfirmModal;
      const statusModal = hostComponent.status as StatusModal;

      confirmModal.open();
      hostComponent.pend.set(true);
      fixture.detectChanges();

      // Usuário tenta fechar durante pending: a diretiva CANCELA o hide
      // (defaultPrevented === true). Um hide cancelado não inicia a fila —
      // a abertura do modal de sucesso não pode ficar retida por ele.
      const hideEvent = new Event('hide.bs.modal', { cancelable: true, bubbles: true });
      confirmElement.dispatchEvent(hideEvent);
      expect(hideEvent.defaultPrevented).toBeTrue();

      statusModal.open('Sucesso', 'Operação independente.');
      expect(calls).toEqual(['show', 'show']);
      expect(statusModal.visivel()).toBeTrue();
      expect(confirmModal.visivel()).toBeTrue(); // modal de confirmação permanece aberto
    });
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
      const hostComponent = fixture.componentInstance;
      const confirmModal = hostComponent.confirm as ConfirmModal;
      const statusModal = hostComponent.status as StatusModal;

      // 1) Abre a confirmação (nenhum modal fechando → show imediato).
      confirmModal.open();
      expect(calls).toEqual(['show']);
      expect(confirmModal.visivel()).toBeTrue();

      // 2) close() dispara hide.bs.modal CANCELÁVEL no elemento. Como não há
      //    fechamento bloqueado, o fake Bootstrap NÃO cancela e emite
      //    hidden.bs.modal automaticamente — o serial marca o fechamento
      //    como pendente no hide e o sincroniza/libera a fila no hidden,
      //    tudo dentro do mesmo close() síncrono.
      confirmModal.close();
      // hide + hidden já foram emitidos pelo fake: calls = show, hide.
      expect(calls).toEqual(['show', 'hide']);
      expect(confirmModal.visivel()).toBeFalse();

      // A fila foi liberada pelo hidden do fake durante o close(): o modal
      // de sucesso abre IMEDIATAMENTE (sem espera) — comportamento do
      // fake realista, que emite hidden no mesmo tick do hide não cancelado.
      statusModal.open('Sucesso', 'Registro excluído.');
      expect(calls).toEqual(['show', 'hide', 'show']);
      expect(statusModal.visivel()).toBeTrue();
    });

    it('deve cancelar a abertura agendada quando o componente é destruído', () => {
      const confirmElement = (fixture.nativeElement as HTMLElement)
        .querySelector('app-confirm-modal .modal.fade') as HTMLElement;

      const hostComponent = fixture.componentInstance;
      const confirmModal = hostComponent.confirm as ConfirmModal;

      // Outro modal em fechamento → a abertura do confirm é agendada.
      const otherElement = (fixture.nativeElement as HTMLElement)
        .querySelector('app-status-modal .modal.fade') as HTMLElement;
      beginModalClosing(otherElement);

      confirmModal.open();
      expect(calls).toEqual([]);

      // Destruição com abertura agendada: o show NUNCA pode executar depois.
      fixture.destroy();
      confirmElement.dispatchEvent(new Event('hide.bs.modal', { cancelable: true, bubbles: true }));
      otherElement.dispatchEvent(new Event('hidden.bs.modal', { bubbles: true }));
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
      const hostComponent = fixture.componentInstance;
      const confirmModal = hostComponent.confirm as ConfirmModal;
      const statusModal = hostComponent.status as StatusModal;

      // Sanidade: os ViewChild estão resolvidos e as instâncias Bootstrap
      // foram criadas (o fake registra show/hide no array `calls`).
      expect(confirmModal).toBeTruthy();
      expect(statusModal).toBeTruthy();

      // Diagnóstico: verifica se o fake Bootstrap está instalado e se o
      // elemento do modal existe (o createBootstrapModal precisa dele).
      const modalElement = (fixture.nativeElement as HTMLElement)
        .querySelector('app-confirm-modal .modal.fade') as HTMLElement;
      expect(modalElement).toBeTruthy();
      expect((globalThis as { bootstrap?: unknown }).bootstrap).toBeTruthy();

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
      // dentro do mesmo tick (fecharBloqueado da diretiva segue stale-true).
      // close() marca o fechamento como AUTORIZADO: a diretiva NÃO cancela
      // o hide (defaultPrevented === false) e o fake Bootstrap emite o
      // hidden — o fechamento autorizado não é bloqueado.
      hostComponent.pend.set(false);
      confirmModal.close();
      expect(calls).toEqual(['show', 'hide']);

      // O fake Bootstrap emitiu hidden.bs.modal durante o close(): a serial
      // foi liberada e o modal de sucesso pode abrir.
      statusModal.open('Sucesso', 'Registro excluído.');
      expect(calls).toEqual(['show', 'hide', 'show']);
      expect(statusModal.visivel()).toBeTrue();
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

    it('fechamento autorizado com pending stale-true: defaultPrevented === false e hidden emitido', () => {
      const host = fixture.nativeElement as HTMLElement;
      const confirmElement = host.querySelector('app-confirm-modal .modal.fade') as HTMLElement;
      const hostComponent = fixture.componentInstance;
      const confirmModal = hostComponent.confirm as ConfirmModal;
      const statusModal = hostComponent.status as StatusModal;

      // Abre, confirma (pending=true) e roda detectChanges — durante o voo
      // da requisição a diretiva tem fecharBloqueado=true.
      confirmModal.open();
      hostComponent.confirmar();
      fixture.detectChanges();
      expect(confirmModal.pending()).toBeTrue();

      // CENÁRIO CRÍTICO: pai define pending=false e chama close() no mesmo
      // tick. O signal do pai ainda não propagou — a diretiva segue com
      // fecharBloqueado stale-true. SEM a marca de fechamento autorizado,
      // a diretiva cancelaria o hide (defaultPrevented === true) e o modal
      // NÃO fecharia. COM a marca (close() a coloca antes de hide()), o
      // evento NÃO é cancelado e o fake Bootstrap emite hidden.
      hostComponent.pend.set(false);
      confirmModal.close();

      // O close() autorizado já concluiu o ciclo durante o close(): hide não
      // cancelado (defaultPrevented false no hide REAL — se fosse cancelado,
      // o fake não teria emitido hidden e 'hidden' não constaria no fluxo).
      // A marca foi consumida no hide real; um novo hide NÃO autorizado é
      // bloqueado pela diretiva (pendente stale ainda true) — e o fake NÃO
      // emite hidden porque este hide foi cancelado.
      // Marca consumida + pending propagado → um hide NÃO autorizado (o
      // dispatch manual abaixo simula a tentativa do usuário) é bloqueado
      // pela diretiva (defaultPrevented === true).
      const hideEvent = new Event('hide.bs.modal', { cancelable: true, bubbles: true });
      confirmElement.dispatchEvent(hideEvent);
      expect(hideEvent.defaultPrevented).toBeTrue(); // usuário bloqueado durante pending

      // O close() autorizado concluiu o ciclo (hide não cancelado → hidden
      // emitido pelo fake → serial liberada), então o modal de sucesso abre
      // IMEDIATAMENTE — sem espera pela animação.
      statusModal.open('Sucesso', 'Registro excluído.');
      expect(statusModal.visivel()).toBeTrue();
      // Sequência: show do confirm, hide do close autorizado (não cancelado
      // → hidden emitido → serial liberada) e show do status sem espera. O
      // hide bloqueado do dispatch manual NÃO entra na fila (a serial não
      // fica pendente) e não passa pelo hide() do fake, então não registra
      // 'hide' em `calls` — e mesmo se registrasse, a diretiva o cancelaria.
      expect(calls).toEqual(['show', 'hide', 'show']);
    });

    it('tentativa de fechamento do usuário durante pending: hide cancelado e modal permanece aberto', () => {
      const host = fixture.nativeElement as HTMLElement;
      const confirmElement = host.querySelector('app-confirm-modal .modal.fade') as HTMLElement;
      const hostComponent = fixture.componentInstance;
      const confirmModal = hostComponent.confirm as ConfirmModal;

      // Abre, confirma (pending=true) e roda detectChanges — durante o voo
      // da requisição a diretiva tem fecharBloqueado=true.
      confirmModal.open();
      hostComponent.confirmar();
      fixture.detectChanges();
      expect(confirmModal.pending()).toBeTrue();

      // O usuário tenta fechar (ESC/backdrop/X/Cancelar) durante a operação
      // pendente: SEM marca de autorização, a diretiva cancela o hide —
      // defaultPrevented === true e o fake Bootstrap NÃO emite hidden.
      const hideEvent = new Event('hide.bs.modal', { cancelable: true, bubbles: true });
      confirmElement.dispatchEvent(hideEvent);
      expect(hideEvent.defaultPrevented).toBeTrue();

      // O modal permanece aberto (nenhum hidden foi emitido) e o serial de
      // fechamento NÃO entrou em pendência (o hide cancelado não o inicia).
      expect(confirmModal.visivel()).toBeTrue();
      expect(calls).toEqual(['show']); // só o show original; nenhum hide/hidden
    });

    it('close autorizado após pending stale-true libera a fila para o modal de sucesso sem espera', () => {
      const hostComponent = fixture.componentInstance;
      const confirmModal = hostComponent.confirm as ConfirmModal;
      const statusModal = hostComponent.status as StatusModal;

      confirmModal.open();
      hostComponent.confirmar();
      fixture.detectChanges();

      // Close autorizado no mesmo tick do pending=false (input stale-true).
      hostComponent.pend.set(false);
      confirmModal.close();

      // O fechamento autorizado NÃO entra na fila de fechamento (a serial é
      // consumida no hide e não chama beginModalClosing), então o modal de
      // sucesso abre IMEDIATAMENTE — sem segurar a abertura.
      statusModal.open('Sucesso', 'Registro excluído.');
      expect(calls).toEqual(['show', 'hide', 'show']);
      expect(statusModal.visivel()).toBeTrue();
    });
  });
});