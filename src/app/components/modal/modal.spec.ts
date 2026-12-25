import { Component, provideZonelessChangeDetection, signal, ViewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ConfirmModal } from './confirm-modal';
import { StatusModal } from './status-modal';
import { beginModalClosing, BootstrapGlobal, resetClosingSerial, scheduleWhenModalsReady } from '../../utils/bootstrap-modal';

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
   * Instala o fake Bootstrap realista no globalThis. O show() dispara
   * show.bs.modal e emite shown.bs.modal no mesmo tick (transição sem
   * animação — equivalente ao estado estático); o hide() dispara
   * hide.bs.modal cancelável no elemento do modal e hidden.bs.modal só é
   * emitido se o evento não foi cancelado (defaultPrevented === false).
   */
  function installFakeBootstrap(): void {
    calls = [];
    class FakeModal {
      private readonly element: HTMLElement;
      constructor(element: HTMLElement) {
        this.element = element;
      }
      show(): void {
        calls.push('show');
        this.element.dispatchEvent(new Event('show.bs.modal'));
        this.element.dispatchEvent(new Event('shown.bs.modal'));
      }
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
    // Destroi os fixtures criados no teste ANTES de limpar o fake
    // Bootstrap: o ngOnDestroy dos modais (disposeModalSafely) precisa da
    // instância do fake para coordenar a destruição com o ciclo de vida.
    // O teardown dispara o `disposed` dos elementos — inócuo depois da
    // limpeza do fake.
    TestBed.resetTestingModule();

    delete (globalThis as { bootstrap?: unknown }).bootstrap;
    // O closingSerial é singleton de módulo: reset evita que um fechamento
    // pendente de um teste contamine os seguintes (fila de abertura).
    resetClosingSerial();
    // Cleanup defensivo do body (modais destruídos no meio de uma
    // transição podem ter recursos pendentes).
    document.body.classList.remove('modal-open');
    document.body.style.removeProperty('overflow');
    document.body.style.removeProperty('padding-right');
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => backdrop.remove());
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
        show(): void {
          calls.push('show');
          // Abertura assíncrona: show.bs.modal é imediato, mas o shown
          // (transição concluída) depende de evento/animação — o teste o
          // dispara via element.dispatchEvent quando necessário.
          this.element.dispatchEvent(new Event('show.bs.modal'));
        }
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

      // 1) confirm.open e conclusão da abertura (shown): o fake assíncrono
      //    dispara show.bs.modal e o teste emite o shown.bs.modal quando a
      //    transição termina.
      confirmModal.open();
      expect(calls).toEqual(['show']);
      confirmElement.dispatchEvent(new Event('shown.bs.modal', { bubbles: true }));
      expect(confirmModal.visivel()).toBeTrue();

      // 2) close() programático AUTORIZADO após a abertura concluída:
      //    hide.bs.modal não cancelado (a marca dispensa o bloqueio) — a
      //    serial entra em pendência; o fake NÃO emite hidden (animação em
      //    andamento controlada pelo teste).
      confirmModal.close();
      expect(calls).toEqual(['show', 'hide']);

      // 3) O modal de sucesso NÃO pode abrir antes do hidden: o fechamento
      //    autorizado entrou na coordenação (serial pendente).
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

        // 1) Abrir confirmação e concluir a abertura (shown).
        confirmModal.open();
        expect(calls).toEqual(['show']);
        confirmElement.dispatchEvent(new Event('shown.bs.modal', { bubbles: true }));

        // 2) Solicitar fechamento autorizado: hide.bs.modal não cancelado
        //    (a marca de autorização dispensa o bloqueio) — a serial de
        //    fechamento entra em pendência; o fake NÃO emite hidden.
        confirmModal.close();
        expect(calls).toEqual(['show', 'hide']);

        // 3) Solicitar abertura do modal de sucesso (fica agendada).
        statusModal.open('Sucesso', 'Registro excluído.');

        // 4) Aguardar 400ms SEM emitir hidden.bs.modal: o decurso do tempo
        //    não autoriza a abertura (animação prolongada do Bootstrap).
        jasmine.clock().tick(400);
        expect(calls).toEqual(['show', 'hide']);
        expect(statusModal.visivel()).toBeFalse();

        // 5) Emitir hidden.bs.modal da confirmação.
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

        // Abertura concluída e fechamento autorizado (hide.bs.modal não
        // cancelado entra na serial; o fake não emite hidden).
        confirmModal.open();
        confirmElement.dispatchEvent(new Event('shown.bs.modal', { bubbles: true }));
        confirmModal.close();
        expect(calls).toEqual(['show', 'hide']);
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

    it('destruição do componente DURANTE o fechamento (antes do hidden): fila RETIDA até a finalização segura', () => {
      jasmine.clock().install();
      try {
        const confirmElement = (fixture.nativeElement as HTMLElement)
        .querySelector('app-confirm-modal .modal.fade') as HTMLElement;
        const hostComponent = fixture.componentInstance;
        const confirmModal = hostComponent.confirm as ConfirmModal;

        // Sucessor em fixture SEPARADO: sobrevive à destruição do host e
        // sua abertura agendada só pode executar na liberação da fila.
        const statusFixture = TestBed.createComponent(StatusModal);
        statusFixture.detectChanges();
        const statusModal = statusFixture.componentInstance;

        // 1) Abrir e concluir a abertura; 2) iniciar o fechamento
        //    autorizado (hide.bs.modal → serial de fechamento pendente; a
        //    transição do Bootstrap está em andamento — o hidden não chegou).
        confirmModal.open();
        confirmElement.dispatchEvent(new Event('shown.bs.modal', { bubbles: true }));
        hostComponent.pend.set(true);
        fixture.detectChanges();
        hostComponent.pend.set(false);
        confirmModal.close();
        expect(calls).toEqual(['show', 'hide']);

        // 3) Abertura do modal posterior agendada durante o fechamento.
        statusModal.open('Sucesso', 'Registro excluído.');

        // 4) O Angular DESTRÓI o componente no meio da transição — antes
        //    do hidden.bs.modal. A destruição é coordenada com o ciclo de
        //    vida: a instância de CONFIRMAÇÃO não é descartada de imediato
        //    (nenhum callback assíncrono acessa a instância destruída), a
        //    fila é RETIDA (holdModalQueue) e nenhum erro é lançado. O
        //    dispose presente é do modal de aviso EMBUTIDO no host (nunca
        //    aberto — fase 'hidden', descarte direto na destruição).
        expect(() => fixture.destroy()).not.toThrow();
        expect(calls).toEqual(['show', 'hide', 'dispose']);

        // 5) Regressão: o decurso do tempo não libera prematuramente um
        //    fechamento em finalização — o modal posterior permanece
        //    fechado (um teardown controlado não é recuperado por
        //    abandono: só finaliza na conclusão da transição). A
        //    finalização ocorre quando o hidden do ciclo de fechamento
        //    chega — evento de conclusão; então a fila é liberada e o
        //    sucessor abre exatamente uma vez.
        jasmine.clock().tick(400);
        jasmine.clock().tick(1000);
        expect(calls).toEqual(['show', 'hide', 'dispose']);
        expect(statusModal.visivel()).toBeFalse();

        confirmElement.dispatchEvent(new Event('hidden.bs.modal', { bubbles: true }));
        expect(calls).toEqual(['show', 'hide', 'dispose', 'dispose', 'show']);
        expect(statusModal.visivel()).toBeTrue();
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

    it('fechamento ADIADO durante a abertura bloqueia a fila: o sucesso só abre após o hidden da confirmação', () => {
      jasmine.clock().install();
      try {
        const confirmElement = (fixture.nativeElement as HTMLElement)
          .querySelector('app-confirm-modal .modal.fade') as HTMLElement;
        const hostComponent = fixture.componentInstance;
        const confirmModal = hostComponent.confirm as ConfirmModal;
        const statusModal = hostComponent.status as StatusModal;

        // 1) Abertura em andamento (fase 'opening'): close() ADIA o hide
        //    para o shown.bs.modal.
        confirmModal.open();
        expect(calls).toEqual(['show']);
        confirmModal.close();
        expect(calls).toEqual(['show']);

        // 2) Abertura do modal de sucesso IMEDIATAMENTE após o close(): a
        //    fila está bloqueada pelo fechamento adiado (holdModalQueue) —
        //    o sucesso NÃO abre: o modal de confirmação ainda está visível.
        statusModal.open('Sucesso', 'Registro excluído.');
        expect(calls).toEqual(['show']);
        expect(statusModal.visivel()).toBeFalse();

        // 3) Decurso de tempo não libera o fechamento adiado.
        jasmine.clock().tick(400);
        expect(calls).toEqual(['show']);
        expect(statusModal.visivel()).toBeFalse();

        // 4) shown.bs.modal da confirmação: o hide autorizado é solicitado
        //    EXATAMENTE UMA VEZ e o bloqueio temporário é liberado — a
        //    coordenação passa a ser o serial de fechamento (beginModalClosing).
        confirmElement.dispatchEvent(new Event('shown.bs.modal', { bubbles: true }));
        expect(calls).toEqual(['show', 'hide']);

        // 5) O sucesso continua fechado até o hidden da confirmação.
        expect(statusModal.visivel()).toBeFalse();

        // 6) hidden.bs.modal da confirmação: o sucesso abre EXATAMENTE uma
        //    vez (liberação única, sem abertura prematura antes do hidden).
        confirmElement.dispatchEvent(new Event('hidden.bs.modal', { bubbles: true }));
        expect(calls).toEqual(['show', 'hide', 'show']);
        expect(statusModal.visivel()).toBeTrue();
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('múltiplos close() durante a abertura não adquiram bloqueios adicionais', () => {
      const confirmElement = (fixture.nativeElement as HTMLElement)
        .querySelector('app-confirm-modal .modal.fade') as HTMLElement;
      const hostComponent = fixture.componentInstance;
      const confirmModal = hostComponent.confirm as ConfirmModal;
      const statusModal = hostComponent.status as StatusModal;

      // close() repetido durante a abertura: um único fechamento adiado.
      confirmModal.open();
      confirmModal.close();
      confirmModal.close();
      confirmModal.close();
      expect(calls).toEqual(['show']);

      // shown: hide solicitado exatamente UMA vez e a retenção liberada.
      confirmElement.dispatchEvent(new Event('shown.bs.modal', { bubbles: true }));
      expect(calls).toEqual(['show', 'hide']);

      // hidden: liberação normal da fila — se houvesse retenção duplicada,
      // o sucesso não abriria (a fila permaneceria bloqueada para sempre).
      confirmElement.dispatchEvent(new Event('hidden.bs.modal', { bubbles: true }));
      statusModal.open('Sucesso', 'Registro excluído.');
      expect(calls).toEqual(['show', 'hide', 'show']);
      expect(statusModal.visivel()).toBeTrue();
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

  describe('destruição segura durante transições do Bootstrap', () => {
    // ─────────────────────────────────────────────────────────────────────
    // Pendências da revisão do commit 9e080c7: a destruição de um modal
    // durante uma transição do Bootstrap (abertura ou fechamento em
    // andamento) é coordenada com o ciclo de vida — nenhum callback
    // assíncrono acessa a instância destruída, os recursos do body são
    // restaurados pelo próprio ciclo de fechamento do Bootstrap e nenhum
    // modal antigo interfere nos recursos de outro.
    //
    // O fake ASSÍNCRONO abaixo reproduz o comportamento de transição do
    // Bootstrap 5.3.8: show() dispara show.bs.modal e agenda o
    // shown.bs.modal (janela de abertura); hide() dispara hide.bs.modal
    // cancelável e agenda o hidden.bs.modal (janela de fechamento) — com
    // timing controlável pelo teste (sem jasmine.clock, que pausaria os
    // timers reais agendados pelo fake).
    // ─────────────────────────────────────────────────────────────────────
    /** Transições pendentes do fake — concluídas pelo teste via completeNextTransition(). */
    let transitions: (() => void)[] = [];

    function installTransitionFakeBootstrap(): void {
      calls = [];
      transitions = [];
      class TransitionFakeModal {
        private readonly element: HTMLElement;
        constructor(element: HTMLElement) {
          this.element = element;
        }
        show(): void {
          calls.push('show');
          // Recursos do body criados pelo Bootstrap na abertura (o teste
          // verifica sua restauração após a destruição segura).
          document.body.classList.add('modal-open');
          document.body.style.setProperty('overflow', 'hidden');
          const backdrop = document.createElement('div');
          backdrop.className = 'modal-backdrop fade show';
          document.body.appendChild(backdrop);
          this.element.classList.add('show');
          this.element.style.display = 'block';
          this.element.dispatchEvent(new Event('show.bs.modal'));
          // Abertura assíncrona FIEL e determinística: o shown.bs.modal não
          // chega sozinho — ele fica pendente até o teste concluir a
          // transição via completeNextTransition().
          transitions.push(() => {
            this.element.dispatchEvent(new Event('shown.bs.modal'));
          });
        }
        hide(): void {
          calls.push('hide');
          const evt = new Event('hide.bs.modal', { cancelable: true, bubbles: true });
          this.element.dispatchEvent(evt);
          if (evt.defaultPrevented) return;
          // Fechamento assíncrono FIEL e determinístico: a limpeza dos
          // recursos do body e o hidden.bs.modal ficam pendentes até o teste
          // concluir a transição — sem timers reais, o que tornava o fake
          // sensível à carga da máquina (flakiness).
          transitions.push(() => {
            this.element.classList.remove('show');
            this.element.style.display = 'none';
            document.body.classList.remove('modal-open');
            document.body.style.removeProperty('overflow');
            document.querySelectorAll('.modal-backdrop').forEach((b) => b.remove());
            this.element.dispatchEvent(new Event('hidden.bs.modal', { bubbles: true }));
          });
        }
        dispose(): void { calls.push('dispose'); }
        on(): void { /* eventos são simulados via dispatch no elemento */ }
        off(): void { /*idem*/ }
      }
      (globalThis as { bootstrap?: unknown }).bootstrap = { Modal: TransitionFakeModal } as unknown as BootstrapGlobal;
    }

    /** Conclui a transição pendente do fake (shown ou hidden) — de forma determinística. */
    function completeNextTransition(): void {
      const next = transitions.shift();
      next?.();
    }

    let fixture: ComponentFixture<TransitionHostComponent>;

    @Component({
      imports: [ConfirmModal, StatusModal],
      template: `
        <app-confirm-modal #confirm [pending]="pending()">Fechar o registro?</app-confirm-modal>
        <app-status-modal #status />
      `,
    })
    class TransitionHostComponent {
      readonly pend = signal(false);
      pending = () => this.pend();

      @ViewChild('confirm', { static: true }) confirm?: ConfirmModal;
      @ViewChild('status', { static: true }) status?: StatusModal;
    }

    beforeEach(async () => {
      await TestBed.configureTestingModule({
        imports: [TransitionHostComponent],
        providers: [provideZonelessChangeDetection()],
      }).compileComponents();

      installTransitionFakeBootstrap();
      fixture = TestBed.createComponent(TransitionHostComponent);
      fixture.detectChanges();
    });

    afterEach(() => {
      // Cleanup defensivo: garante que nenhum teste deixe resíduo no body.
      document.body.classList.remove('modal-open');
      document.body.style.removeProperty('overflow');
      document.body.style.removeProperty('padding-right');
      document.querySelectorAll('.modal-backdrop').forEach((backdrop) => backdrop.remove());
    });

    it('TESTE 1 — destruição DURANTE o fechamento: sem exceção, sem backdrop órfão e body restaurado', async () => {
      const confirmModal = fixture.componentInstance.confirm as ConfirmModal;
      const confirmElement = (fixture.nativeElement as HTMLElement)
        .querySelector('app-confirm-modal .modal.fade') as HTMLElement;

      // 1) Abrir e concluir a abertura: o teste despacha o shown.bs.modal
      //    (fase 'shown').
      confirmModal.open();
      expect(calls).toContain('show');
      completeNextTransition();
      expect(confirmElement.classList.contains('show')).toBeTrue();

      // 2) Solicitar fechamento autorizado e aguardar o início da
      //    transição (hide.bs.modal → fase 'closing').
      confirmModal.close();
      expect(calls).toContain('hide');

      // 3) Destruir o componente ANTES do hidden.bs.modal — a transição
      //    de fechamento ainda está em andamento. A instância NÃO é
      //    descartada de imediato: nenhum callback assíncrono pode acessar
      //    uma instância destruída.
      expect(() => fixture.destroy()).not.toThrow();

      // 4) Concluir a transição: o finalize seguro só então descarta a
      //    instância (nenhum callback do Bootstrap acessa a instância
      //    destruída — sem exceção).
      completeNextTransition();
      expect(calls).toContain('dispose');

      // 5) Nenhum backdrop órfão permanece no body e a destruição não
      //    interferiu nos recursos globais (a limpeza é do ciclo do
      //    Bootstrap, escopo a escopo de modal).
      expect(document.querySelectorAll('.modal-backdrop').length).toBe(0);
    });

    it('close() durante a abertura: aguarda o shown antes de solicitar o hide', () => {
      const confirmModal = fixture.componentInstance.confirm as ConfirmModal;

      // 1) Abertura em andamento (show disparado; o shown permanece
      //    pendente até o teste concluir a transição — fase 'opening').
      confirmModal.open();
      expect(calls).toEqual(['show']);

      // 2) Fechamento solicitado ANTES do shown: o Bootstrap ignora hide()
      //    durante uma transição de abertura — o programa adia o hide e
      //    registra o fechamento autorizado para o shown.
      confirmModal.close();
      expect(calls).toEqual(['show']);

      // 3) O teste conclui a abertura (shown): o hide autorizado é
      //    solicitado exatamente uma vez. A transição de fechamento fica
      //    pendente até o teste concluí-la.
      completeNextTransition();
      expect(calls).toEqual(['show', 'hide']);
      expect(confirmModal.visivel()).toBeTrue();

      // 4) O teste conclui a transição de fechamento (hidden) — a fase do
      //    lifecycle é atualizada e o modal fica visivelmente oculto.
      completeNextTransition();
      expect(calls).toEqual(['show', 'hide']);
      expect(confirmModal.visivel()).toBeFalse();
    });

    it('TESTE 2 — destruição DURANTE a abertura: sem exceção, sem elementos órfãos e fila funcional', async () => {
      const confirmModal = fixture.componentInstance.confirm as ConfirmModal;

      // 1) Solicitar abertura e destruir antes do shown.bs.modal (a
      //    abertura assíncrona ainda está em andamento).
      confirmModal.open();
      expect(() => fixture.destroy()).not.toThrow();

      // 2) Concluir as transições: o finalize seguro fecha o modal
      //    autorizado e descarta a instância — sem exceção. Sequência do
      //    fake determinístico: show é disparado; o dispose do aviso
      //    embutido (fase 'hidden') ocorre na destruição do host; o
      //    teardown de CONFIRMAÇÃO espera o shown (1ª transição) e
      //    solicita o fechamento autorizado (hide, fase 'closing'); a
      //    2ª transição conclui o ciclo de fechamento e a finalização
      //    segura descarta a instância.
      completeNextTransition(); // shown → hide autorizado pelo teardown
      completeNextTransition(); // hidden → finalize seguro (dispose)
      expect(calls).toEqual(['show', 'dispose', 'hide', 'dispose']);

      // 3) Nenhum elemento do modal CONFIRMAÇÃO órfão no body: o elemento
      //    foi removido após a finalização. O elemento do modal de aviso
      //    (nunca aberto) permanece no host — sua destruição segue o ciclo
      //    normal do Angular (fase 'hidden', sem transição).
      expect(
        document.querySelector(
          'app-confirm-modal .modal.fade',
        ),
      ).toBeNull();

      // 4) A fila voltou a funcionar: um novo agendamento executa
      //    imediatamente (nenhum hold/retenção órfã).
      let executed = false;
      scheduleWhenModalsReady(() => (executed = true));
      expect(executed).toBeTrue();
    });

    it('TESTE 3 — isolamento dos recursos: destruir o modal A fechado não afeta o modal B aberto', async () => {
      const confirmModal = fixture.componentInstance.confirm as ConfirmModal;
      const statusModal = fixture.componentInstance.status as StatusModal;
      const confirmFixture = fixture;

      // 1) Abrir A (confirmação) e concluir a abertura (shown).
      confirmModal.open();
      completeNextTransition();

      // 2) Fechar A e concluir as transições de fechamento + finalização
      //    segura (ciclo completo — os recursos de A são limpos pelo
      //    próprio Bootstrap; o dispose do teardown da instância também é
      //    concluído antes do próximo teste).
      confirmModal.close();
      completeNextTransition(); // hidden → serial liberada, fila drenada

      // 3) Abrir B (aviso) e concluir sua abertura.
      statusModal.open('Sucesso', 'Registro excluído.');
      completeNextTransition();

      // 4) Destruir o componente A (já fechado — fase 'hidden').
      expect(() => confirmFixture.destroy()).not.toThrow();

      // 5) B continua aberto: seus recursos do body foram preservados — a
      //    destruição de A não limpou o estado global de forma
      //    indiscriminada.
      const statusElement = (confirmFixture.nativeElement as HTMLElement)
        .ownerDocument
        .querySelector('app-status-modal .modal.fade') as HTMLElement | null;
      expect(statusElement).not.toBeNull();
      expect(statusElement!.classList.contains('show')).toBeTrue();
      expect(document.body.classList.contains('modal-open')).toBeTrue();
      expect(document.body.style.overflow).toBe('hidden');
      expect(document.querySelectorAll('.modal-backdrop').length).toBe(1);
    });

    it('TESTE 4a — aberturas agendadas: modal sucessor vivo abre após a finalização segura do teardown', async () => {
      // A (confirmação) e B (aviso) em fixtures SEPARADOS: ao destruir o
      // fixture do A, o componente B sobrevive e sua abertura agendada
      // deve executar após a finalização segura do teardown.
      const statusFixture = TestBed.createComponent(StatusModal);
      statusFixture.detectChanges();
      const statusModal = statusFixture.componentInstance;

      const confirmModal = fixture.componentInstance.confirm as ConfirmModal;

      // 1) Abrir A e concluir a abertura (shown).
      confirmModal.open();
      completeNextTransition();

      // 2) Iniciar o fechamento autorizado: o hide.bs.modal entra na
      //    coordenação (serial pendente). A transição de fechamento fica
      //    pendente — o teste NÃO a conclui.
      confirmModal.close();
      expect(calls).toEqual(['show', 'hide']);

      // 3) Agendar a abertura de B (retida pela fila — a serial está
      //    pendente) e destruir o componente A com a transição de
      //    fechamento em andamento: a destruição é coordenada com o ciclo
      //    de vida — o dispose seguro já foi registrado (a finalização do
      //    elemento ocorre quando o ciclo termina).
      statusModal.open('Sucesso', 'Registro excluído.');
      expect(() => fixture.destroy()).not.toThrow();
      expect(calls).toEqual(['show', 'hide', 'dispose']);

      // 4) Concluir a transição de fechamento: a finalização segura
      //    conclui (dispose) e a fila é liberada — B (que sobrevive ao
      //    teardown) abre exatamente UMA vez, sem reexecuções.
      completeNextTransition();
      expect(calls.filter((c) => c === 'show').length).toBe(2);
      expect(calls).toContain('dispose');
      expect(statusModal.visivel()).toBeTrue();
    });

    it('TESTE 4b — aberturas agendadas: modal sucessor destruído junto tem a abertura cancelada', async () => {
      const confirmModal = fixture.componentInstance.confirm as ConfirmModal;
      const statusModal = fixture.componentInstance.status as StatusModal;

      // 1) Abrir A, concluir o ciclo de fechamento (hidden + finalização
      //    segura) e agendar a abertura de B após um novo fechamento
      //    autorizado em andamento: B fica na fila (hold do teardown
      //    mantém a fila retida).
      confirmModal.open();
      completeNextTransition(); // shown
      confirmModal.close();
      // Conclui a finalização segura da transição de fechamento (o dispose
      // da confirmação só ocorre quando o ciclo termina) antes de agendar o
      // sucessor — assim o cenário exercita exatamente o cancelamento do
      // agendamento na destruição.
      completeNextTransition(); // hidden → serial liberada
      confirmModal.close();
      statusModal.open('Sucesso', 'Registro excluído.');

      // 2) Destruir a tela INTEIRA: o agendamento de B é cancelado na
      //    destruição do componente B — o sucessor destruído não abre.
      expect(() => fixture.destroy()).not.toThrow();

      // 3) Após a finalização segura do teardown, NENHUM show adicional
      //    foi executado: o cancelamento removeu o callback da fila.
      const showCount = calls.filter((c) => c === 'show').length;
      expect(showCount).toBe(1);
      expect(statusModal.visivel()).toBeFalse();
    });

    it('FECHAMENTO ADIADO DURANTE A ABERTURA: a fila fica bloqueada e o sucessor abre uma única vez após o hidden', () => {
      // B em fixture SEPARADO (sobrevive à destruição do host).
      const statusFixture = TestBed.createComponent(StatusModal);
      statusFixture.detectChanges();
      const statusModal = statusFixture.componentInstance;

      const confirmModal = fixture.componentInstance.confirm as ConfirmModal;

      // 1) close() durante a fase 'opening': o hide é adiado para o
      //    shown.bs.modal e a fila global fica bloqueada
      //    (holdModalQueue) — o modal ainda está visível.
      confirmModal.open();
      confirmModal.close();
      expect(calls).toEqual(['show']);

      // 2) Abertura do sucessor IMEDIATAMENTE após o close(): retida pela
      //    fila bloqueada — a confirmação ainda não fechou.
      statusModal.open('Sucesso', 'Registro excluído.');
      expect(statusModal.visivel()).toBeFalse();

      // 3) O teste conclui a abertura (shown): o hide autorizado é
      //    solicitado exatamente uma vez e o bloqueio temporário é
      //    liberado — a coordenação passa a ser o serial de fechamento. O
      //    body mantém modal-open enquanto o modal (ainda em fechamento)
      //    está visível e o sucessor permanece fechado.
      completeNextTransition(); // shown → requestAuthorizedClose()
      expect(calls).toEqual(['show', 'hide']);
      expect(document.body.classList.contains('modal-open')).toBeTrue();
      expect(statusModal.visivel()).toBeFalse();

      // 4) O teste conclui a transição de fechamento (hidden): a serial é
      //    liberada, a fila é drenada e o sucessor abre exatamente uma vez
      //    (sem abertura prematura — a fila só é liberada pelo serial no
      //    hidden; sem duplicação).
      completeNextTransition(); // hidden → drain
      expect(calls.filter((c) => c === 'show').length).toBe(2);
      expect(statusModal.visivel()).toBeTrue();
    });

    it('destruir o componente durante o fechamento ADIADO: a fila não fica permanentemente presa', async () => {
      const confirmModal = fixture.componentInstance.confirm as ConfirmModal;

      // 1) close() na fase 'opening': bloqueio temporário adquirido e o
      //    fechamento adiado aguarda o shown.
      confirmModal.open();
      confirmModal.close();
      expect(calls).toEqual(['show']);

      // 2) Destruir o componente ANTES do shown: o fechamento adiado não
      //    pode mais ser executado e o bloqueio temporário é liberado na
      //    destruição (nunca fica pendente para sempre). O dispose seguro
      //    já é registrado — a finalização do elemento ocorre quando o
      //    ciclo termina.
      expect(() => fixture.destroy()).not.toThrow();
      expect(calls).toEqual(['show', 'dispose']);

      // 3) O teste conclui a transição de abertura (shown): o teardown
      //    assume a coordenação — o hide autorizado é solicitado quando a
      //    abertura conclui.
      completeNextTransition(); // shown → hide autorizado pelo teardown
      expect(calls).toEqual(['show', 'dispose', 'hide']);

      // 4) O teste conclui a transição de fechamento (hidden): a finalização
      //    segura descarta a instância e a fila é liberada.
      completeNextTransition(); // hidden → finalize (dispose)
      expect(calls).toEqual(['show', 'dispose', 'hide', 'dispose']);

      // 4) A fila está LIVRE — um novo modal abre imediatamente.
      const freshFixture = TestBed.createComponent(StatusModal);
      freshFixture.detectChanges();
      freshFixture.componentInstance.open('Livre', 'A fila não ficou presa.');
      expect(calls.filter((c) => c === 'show').length).toBe(2);
      expect(freshFixture.componentInstance.visivel()).toBeTrue();
    });
  });
});