import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

import { AdicionarAnotacoes } from './adicionar-anotacoes';
import { AuthService } from '../../../services/auth.service';
import { roleEnum } from '../../../types/role';
import { api_service } from '../../../services/base-url';
import { saveSession } from '../../../services/session-storage';
import { DATA_LOAD_TIMEOUT_MS } from '../../../utils/data-load-state';

describe('AdicionarAnotacoes', () => {
  let component: AdicionarAnotacoes;
  let fixture: ComponentFixture<AdicionarAnotacoes>;
  let httpMock: HttpTestingController;
  let authService: AuthService;

  beforeEach(async () => {
    // A sessão é persistida ANTES da primeira leitura do AuthService,
    // garantindo que os guards de sessão não descartem as respostas.
    sessionStorage.clear();
    saveSession({ token: 'fake-token', role: roleEnum.TEACHER });

    TestBed.configureTestingModule({
      imports: [AdicionarAnotacoes],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    });

    // AuthService é criado AGORA, lendo a sessão do sessionStorage.
    authService = TestBed.inject(AuthService);

    // Sincroniza o signal de sessão com o sessionStorage já persistido —
    // mesmo padrão dos demais testes deste arquivo (saveSession + set).
    authService['_session'].set({ token: 'fake-token', role: roleEnum.TEACHER });

    fixture = TestBed.createComponent(AdicionarAnotacoes);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);

    // O effect roda no primeiro cycle e dispara a requisição inicial de
    // turmas. Engolimos aqui para que cada teste controle suas próprias
    // requisições de forma determinística.
    fixture.detectChanges();
    httpMock.match(`${api_service}/classrooms/my/teacher`)
      .forEach((req) => req.flush({ classrooms: [] }));
  });

  afterEach(() => {
    httpMock.verify();
    sessionStorage.clear();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should start at turma step for teachers', () => {
    expect(component.etapa()).toBe('turma');

    // Recarga manual exercita o fluxo de atualização de turmas.
    component.atualizarTurmas();
    fixture.detectChanges();

    const req = httpMock.expectOne(`${api_service}/classrooms/my/teacher`);
    expect(req.request.method).toBe('GET');
    req.flush({ classrooms: [{ id: 1, name: 'Turma A' }] });
    fixture.detectChanges();

    expect(component.turmas().length).toBe(1);
  });

  it('should go directly to aluno step for responsibles', () => {
    saveSession({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();

    const req = httpMock.expectOne(`${api_service}/students/my/responsible`);
    req.flush([{ id: 5, name: 'Aluno A', gender: 'MALE' }]);

    expect(component.etapa()).toBe('aluno');
    expect(component.alunos().length).toBe(1);
  });

  it('should load students when selecting a classroom', () => {
    saveSession({ token: 'fake-token', role: roleEnum.TEACHER });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.TEACHER });
    fixture.detectChanges();
    httpMock.match(`${api_service}/classrooms/my/teacher`)
      .forEach((req) => req.flush({ classrooms: [] }));

    component.selecionarTurma({ id: 1, name: 'Turma A' });

    const req = httpMock.expectOne(`${api_service}/classrooms/1/students`);
    expect(req.request.method).toBe('GET');
    req.flush({ students: [{ id: 5, name: 'Aluno A' }] });

    expect(component.turmaSelecionada()).toEqual({ id: 1, name: 'Turma A' });
    expect(component.alunoSelecionado()).toBeNull();
    // Após carregar os alunos da turma, avança para a etapa de aluno.
    expect(component.etapa()).toBe('aluno');
  });

  it('deve exibir estado de carregamento enquanto busca as turmas', () => {
    // O beforeEach já engoliu a carga inicial; uma recarga manual exercita
    // o ciclo loading → loaded.
    component.atualizarTurmas();
    fixture.detectChanges();

    expect(component.estadoTurmas()).toBe('loading');

    httpMock
      .expectOne(`${api_service}/classrooms/my/teacher`)
      .flush({ classrooms: [{ id: 1, name: 'Turma A' }] });
    fixture.detectChanges();

    expect(component.estadoTurmas()).toBe('loaded');
  });

  it('deve marcar estado de erro das turmas quando a requisição falha', () => {
    component.atualizarTurmas();
    fixture.detectChanges();

    httpMock
      .expectOne(`${api_service}/classrooms/my/teacher`)
      .flush('Erro', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(component.estadoTurmas()).toBe('error');
  });

  it('deve avançar para etapa aluno após selecionar turma e carregar alunos', () => {
    expect(component.etapa()).toBe('turma');

    component.selecionarTurma({ id: 2, name: 'Turma B' });
    httpMock.expectOne(`${api_service}/classrooms/2/students`)
      .flush({ students: [{ id: 7, name: 'Aluno B' }] });
    fixture.detectChanges();

    expect(component.etapa()).toBe('aluno');
    expect(component.alunos().length).toBe(1);

    // Do aluno para o form, e submissão completa do fluxo.
    component.selecionarAluno({ id: 7, name: 'Aluno B' });
    expect(component.etapa()).toBe('form');

    component.salvarAnotacao({ texto: 'Nota', privado: false, imagem: null });
    httpMock.expectOne(`${api_service}/notes`).flush(null);
    expect(component.salvando()).toBeFalse();
  });

  it('deve cancelar a requisição de alunos quando o usuário volta para turmas', () => {
    component.selecionarTurma({ id: 3, name: 'Turma C' });

    // Requisição ainda pendente — usuário volta para a lista de turmas.
    // O takeUntil interno cancela a requisição real (não há resposta
    // tardia para descartar: o stream upstream é encerrado no cliente).
    const request = httpMock.expectOne(`${api_service}/classrooms/3/students`);
    component.voltarTurma();
    fixture.detectChanges();

    expect(component.etapa()).toBe('turma');
    expect(request.cancelled).toBeTrue();

    // Novo fluxo completo a partir de uma seleção válida: o fluxo continua
    // vivo após o cancelamento e aceita novas emissões.
    component.selecionarTurma({ id: 4, name: 'Turma D' });
    expect(component.alunoSelecionado()).toBeNull();

    httpMock.expectOne(`${api_service}/classrooms/4/students`)
      .flush({ students: [{ id: 9, name: 'Aluno D' }] });
    fixture.detectChanges();

    expect(component.turmaSelecionada()).toEqual({ id: 4, name: 'Turma D' });
    expect(component.etapa()).toBe('aluno');
    expect(component.estadoAlunos()).toBe('loaded');
  });


  it('should move to form step when selecting a student', () => {
    saveSession({ token: 'fake-token', role: roleEnum.TEACHER });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.TEACHER });
    fixture.detectChanges();

    component.selecionarAluno({ id: 5, name: 'Aluno A' });

    expect(component.alunoSelecionado()).toEqual({ id: 5, name: 'Aluno A' });
    expect(component.etapa()).toBe('form');
  });

  it('should save anotation successfully', () => {
    saveSession({ token: 'fake-token', role: roleEnum.TEACHER });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.TEACHER });
    fixture.detectChanges();

    component.selecionarAluno({ id: 5, name: 'Aluno A' });

    component.salvarAnotacao({ texto: 'Ótimo desempenho', privado: false, imagem: null });

    const req = httpMock.expectOne(`${api_service}/notes`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body.get('content')).toBe('Ótimo desempenho');
    req.flush(null);

    expect(component.salvando()).toBeFalse();
  });

  it('should handle error when saving anotation fails', () => {
    saveSession({ token: 'fake-token', role: roleEnum.TEACHER });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.TEACHER });
    fixture.detectChanges();

    component.selecionarAluno({ id: 5, name: 'Aluno A' });

    component.salvarAnotacao({ texto: 'Texto', privado: false, imagem: null });

    const req = httpMock.expectOne(`${api_service}/notes`);
    req.flush('Erro ao salvar', { status: 500, statusText: 'Server Error' });

    expect(component.salvando()).toBeFalse();
  });

  it('should not save when no student is selected', () => {
    component.salvarAnotacao({ texto: 'Texto', privado: false, imagem: null });

    // O guard impede a requisição e o estado de envio nunca liga.
    httpMock.expectNone(() => true);
    expect(component.salvando()).toBeFalse();
  });

  it('should not block duplicate saves once a save completed', () => {
    saveSession({ token: 'fake-token', role: roleEnum.TEACHER });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.TEACHER });
    fixture.detectChanges();

    component.selecionarAluno({ id: 5, name: 'Aluno A' });

    // Primeira submissão completa.
    component.salvarAnotacao({ texto: 'Um', privado: false, imagem: null });
    httpMock.expectOne(`${api_service}/notes`).flush(null);

    // Segunda submissão é permitida (guard apenas bloqueia pendências).
    component.salvarAnotacao({ texto: 'Dois', privado: false, imagem: null });
    httpMock.expectOne(`${api_service}/notes`).flush(null);

    expect(component.salvando()).toBeFalse();
  });

  it('deve proteger o contexto de escrita: resposta do aluno A não limpa o form do aluno B', () => {
    saveSession({ token: 'fake-token', role: roleEnum.TEACHER });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.TEACHER });
    fixture.detectChanges();

    // Fluxo professor: carregar alunos da turma para chegar à etapa 'form'.
    component.selecionarTurma({ id: 1, name: 'Turma A' });
    httpMock.expectOne(`${api_service}/classrooms/1/students`)
      .flush({ students: [{ id: 5, name: 'Aluno A' }] });
    component.selecionarAluno({ id: 5, name: 'Aluno A' });
    expect(component.etapa()).toBe('form');

    // Escrita iniciada para o aluno A (requisição fica pendente).
    component.salvarAnotacao({ texto: 'Nota do A', privado: false, imagem: null });
    const reqA = httpMock.expectOne(`${api_service}/notes`);

    // Guard de contexto: enquanto há escrita pendente, a troca de aluno fica
    // BLOQUEADA (a resposta de A não pode limpar o form do aluno B).
    component.selecionarAluno({ id: 6, name: 'Aluno B' });
    expect(component.alunoSelecionado()?.id).toBe(5);

    reqA.flush(null);

    expect(component.salvando()).toBeFalse();
    expect(component.etapa()).toBe('form');
    expect(component.alunoSelecionado()?.id).toBe(5);

    // Após a escrita completar, a troca de aluno é permitida.
    component.selecionarAluno({ id: 6, name: 'Aluno B' });
    expect(component.alunoSelecionado()?.id).toBe(6);
    expect(component.etapa()).toBe('form');
  });

  it('deve bloquear troca de contexto durante escrita pendente', () => {
    saveSession({ token: 'fake-token', role: roleEnum.TEACHER });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.TEACHER });
    fixture.detectChanges();

    // Fluxo professor: carregar alunos da turma para chegar à etapa 'form'.
    component.selecionarTurma({ id: 1, name: 'Turma A' });
    httpMock.expectOne(`${api_service}/classrooms/1/students`)
      .flush({ students: [{ id: 5, name: 'Aluno A' }] });
    component.selecionarAluno({ id: 5, name: 'Aluno A' });
    expect(component.etapa()).toBe('form');

    component.salvarAnotacao({ texto: 'Nota do A', privado: false, imagem: null });
    // expectOne confirma que a requisição foi disparada (sem flush: fica
    // pendente até o fim do teste, quando o verify do afterEach a consome).

    // Guard de contexto: enquanto há escrita pendente, a troca de aluno e
    // a navegação de volta ficam bloqueadas.
    component.selecionarAluno({ id: 6, name: 'Aluno B' });
    expect(component.alunoSelecionado()?.id).toBe(5);

    component.voltarAluno();
    expect(component.etapa()).toBe('form');

    // A escrita em si não é cancelada (o servidor pode ter processado);
    // apenas os efeitos colaterais são suprimidos fora do contexto.
    // O flush encerra a requisição pendente antes do verify do afterEach.
    httpMock.expectOne(`${api_service}/notes`).flush(null);
  });

  describe('feedback visual da etapa de alunos (DOM real)', () => {
    /** Elemento de feedback renderizado, se houver. */
    function feedbackEl(): HTMLElement | null {
      return (fixture.nativeElement as HTMLElement).querySelector('.data-feedback');
    }

    it('DOM exibe carregamento IMEDIATAMENTE ao selecionar turma (antes da resposta)', () => {
      // A etapa avança para 'aluno' na seleção — o feedback de loading é
      // renderizado no DOM durante o voo da requisição (antes, a etapa só
      // avançava no sucesso e o usuário ficava sem feedback na turma).
      component.selecionarTurma({ id: 1, name: 'Turma A' });
      fixture.detectChanges();

      expect(component.etapa()).toBe('aluno');
      const fb = feedbackEl();
      expect(fb).toBeTruthy();
      expect(fb!.textContent).toContain('Carregando dados...');
      expect(fb!.querySelector('.spinner-border')).toBeTruthy();

      // Resposta chega: feedback some e o seletor de alunos é renderizado.
      httpMock.expectOne(`${api_service}/classrooms/1/students`).flush({
        students: [{ id: 5, name: 'Aluno A' }],
      });
      fixture.detectChanges();

      expect(component.estadoAlunos()).toBe('loaded');
      expect(feedbackEl()).toBeNull();
      expect((fixture.nativeElement as HTMLElement).querySelector('app-selecionar-aluno')).toBeTruthy();
    });

    it('DOM exibe estado de sucesso com a lista de alunos após resposta', () => {
      component.selecionarTurma({ id: 1, name: 'Turma A' });
      httpMock.expectOne(`${api_service}/classrooms/1/students`).flush({
        students: [{ id: 5, name: 'Aluno A' }, { id: 6, name: 'Aluno B' }],
      });
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const seletor = host.querySelector('app-selecionar-aluno');
      expect(seletor).toBeTruthy();
      expect(host.textContent).toContain('Aluno A');
      expect(host.textContent).toContain('Aluno B');
      expect(feedbackEl()).toBeNull();
    });

    it('DOM exibe o botão Voltar para turmas durante o carregamento dos alunos', () => {
      component.selecionarTurma({ id: 7, name: 'Turma X' });
      fixture.detectChanges();

      // Captura a requisição antes do clique para comprovar o cancelamento.
      const pendingRequest = httpMock.expectOne(
        `${api_service}/classrooms/7/students`,
      );

      const button = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('button'),
      ).find((b) => b.textContent?.trim() === 'Voltar para turmas');
      expect(button).toBeTruthy();

      // O retorno reutiliza voltarTurma(): etapa volta para turmas e a
      // carga em voo é cancelada (takeUntil dentro do switchMap). O
      // teardown (verify do backend de teste) exige que a requisição tenha
      // sido removida — comprovando o cancelamento real da leitura.
      button!.click();
      fixture.detectChanges();

      // O clique dispara voltarTurma(), que emite em cancelamentoAlunos$ e
      // desassina a carga em voo — o takeUntil dentro do switchMap cancela a
      // requisição HTTP de verdade (mesmo mecanismo dos demais testes deste
      // arquivo). A requisição sai da fila do backend de teste; caso
      // contrário, o httpMock.verify() do afterEach falha.
      expect(pendingRequest.cancelled).toBeTrue();

      expect(component.etapa()).toBe('turma');
      expect(component.estadoAlunos()).not.toBe('loaded');
      expect(
        (fixture.nativeElement as HTMLElement).querySelector('app-selecionar-aluno'),
      ).toBeNull();
    });

  it('DOM exibe o botão Voltar para turmas durante erro no carregamento dos alunos', () => {
    component.selecionarTurma({ id: 7, name: 'Turma X' });
    fixture.detectChanges();
    httpMock
      .expectOne(`${api_service}/classrooms/7/students`)
      .flush('Erro', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(component.estadoAlunos()).toBe('error');
    const button = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ).find((b) => b.textContent?.trim() === 'Voltar para turmas');
    expect(button).toBeTruthy();
  });

  it('DOM exibe o botão Voltar para turmas durante timeout no carregamento dos alunos', () => {
    component.selecionarTurma({ id: 7, name: 'Turma X' });
    fixture.detectChanges();
    httpMock
      .expectOne(`${api_service}/classrooms/7/students`)
      .error(new ProgressEvent('timeout'));
    fixture.detectChanges();

    expect(component.estadoAlunos()).toBe('error');
    const button = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ).find((b) => b.textContent?.trim() === 'Voltar para turmas');
    expect(button).toBeTruthy();
  });

  it('DOM exibe estado de erro após falha no carregamento de alunos', () => {
      component.selecionarTurma({ id: 1, name: 'Turma A' });
      httpMock
        .expectOne(`${api_service}/classrooms/1/students`)
        .flush('Erro', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      expect(component.estadoAlunos()).toBe('error');
      const fb = feedbackEl();
      expect(fb).toBeTruthy();
      expect(fb!.querySelector('.spinner-border')).toBeNull(); // sem spinner
      expect(fb!.textContent).toContain('Não foi possível carregar os dados.');
      expect(fb!.querySelector('button')).toBeTruthy(); // botão retry
    });

    it('DOM exibe estado de timeout após o prazo no carregamento de alunos', () => {
      // O clock fake precisa estar instalado ANTES de selecionar a turma:
      // o operador `timeout(DATA_LOAD_TIMEOUT_MS)` agenda no scheduler no
      // momento da assinatura.
      jasmine.clock().install();
      try {
        component.selecionarTurma({ id: 1, name: 'Turma A' });
        const req = httpMock.expectOne(`${api_service}/classrooms/1/students`);
        fixture.detectChanges();

        // Estado intermediário: loading já renderizado no DOM.
        const fbLoading = feedbackEl();
        expect(fbLoading).toBeTruthy();
        expect(fbLoading!.textContent).toContain('Carregando dados...');

        // Prazo esgota: estado vira 'timeout' e o feedback é renderizado.
        jasmine.clock().tick(DATA_LOAD_TIMEOUT_MS + 1);
        fixture.detectChanges();

        expect(component.estadoAlunos()).toBe('timeout');
        const fb = feedbackEl();
        expect(fb).toBeTruthy();
        expect(fb!.textContent).toContain('O tempo de espera se esgotou.');
        expect(fb!.querySelector('button')).toBeTruthy(); // botão retry

        // O timeout do RxJS cancelou a requisição original.
        expect(req.cancelled).toBeTrue();
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('DOM exibe lista vazia quando a turma não tem alunos', () => {
      component.selecionarTurma({ id: 1, name: 'Turma A' });
      httpMock.expectOne(`${api_service}/classrooms/1/students`).flush({ students: [] });
      fixture.detectChanges();

      expect(component.estadoAlunos()).toBe('loaded');
      expect(component.alunos().length).toBe(0);
      // Sem feedback pendente; o seletor de alunos é renderizado (vazio).
      expect(feedbackEl()).toBeNull();
      expect((fixture.nativeElement as HTMLElement).querySelector('app-selecionar-aluno')).toBeTruthy();
    });

    it('volta para turmas com carregamento pendente sem avançar etapa obsoleta', () => {
      component.selecionarTurma({ id: 1, name: 'Turma A' });
      const req = httpMock.expectOne(`${api_service}/classrooms/1/students`);

      // Usuário volta antes da resposta: a etapa retorna a 'turma' e a
      // requisição é cancelada (takeUntil dentro do switchMap).
      component.voltarTurma();
      fixture.detectChanges();

      expect(component.etapa()).toBe('turma');
      expect(req.cancelled).toBeTrue();
      expect(feedbackEl()).toBeNull(); // sem feedback pendente na tela de turmas
    });
  });
});