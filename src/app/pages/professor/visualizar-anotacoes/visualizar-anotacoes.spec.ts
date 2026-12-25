import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

import { DATA_LOAD_TIMEOUT_MS } from '../../../utils/data-load-state';

import { VisualizarAnotacoesComponent } from './visualizar-anotacoes';
import { AuthService } from '../../../services/auth.service';
import { roleEnum } from '../../../types/role';
import { api_service } from '../../../services/base-url';
import { NoteDTO } from '../../../models/notes.dto';
import { saveSession } from '../../../services/session-storage';
import { NotesService } from '../../../services/notes/notes.service';
import { StudentsService } from '../../../services/students/students.service';

function notaDTO(overrides: Partial<NoteDTO> & { id: number; content: string }): NoteDTO {
  return {
    studentId: 5,
    studentName: 'Aluno A',
    authorId: 9,
    authorName: 'Prof. João',
    authorRole: 'TEACHER',
    title: 'Anotação',
    type: 'BEHAVIOR',
    status: 'OPEN',
    visibleToResponsible: true,
    createdAt: '2024-01-01T12:00:00Z',
    updatedAt: '2024-01-01T12:00:00Z',
    images: [],
    ...overrides,
  };
}

describe('VisualizarAnotacoesComponent', () => {
  let component: VisualizarAnotacoesComponent;
  let fixture: ComponentFixture<VisualizarAnotacoesComponent>;
  let httpMock: HttpTestingController;
  let authService: AuthService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [VisualizarAnotacoesComponent],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(VisualizarAnotacoesComponent);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
  });

  afterEach(() => {
    httpMock.verify();
    sessionStorage.clear();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should load students for responsible', () => {
    saveSession({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();

    const req = httpMock.expectOne(`${api_service}/students/my/responsible`);
    req.flush([{ id: 5, name: 'Aluno A', gender: 'MALE' }]);

    expect(component.alunos().length).toBe(1);
  });

  it('should load classrooms for teacher', () => {
    saveSession({ token: 'fake-token', role: roleEnum.TEACHER });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.TEACHER });
    fixture.detectChanges();

    const req = httpMock.expectOne(`${api_service}/classrooms/my/teacher`);
    req.flush({ classrooms: [{ id: 1, name: 'Turma A' }] });

    expect(component.turmas().length).toBe(1);
  });

  it('should load students when selecting a classroom', () => {
    saveSession({ token: 'fake-token', role: roleEnum.TEACHER });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.TEACHER });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/classrooms/my/teacher`).flush({ classrooms: [] });

    component.selecionarTurma({ id: 1, name: 'Turma A' });

    const req = httpMock.expectOne(`${api_service}/classrooms/1/students`);
    req.flush({ students: [{ id: 5, name: 'Aluno A' }] });

    expect(component.turmaSelecionada()).toEqual({ id: 1, name: 'Turma A' });
  });

  it('should load anotations when selecting a student', () => {
    saveSession({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/students/my/responsible`).flush([]);

    component.selecionarAluno({ id: 5, name: 'Aluno A' });

    const req = httpMock.expectOne(`${api_service}/notes/student/5`);
    req.flush([notaDTO({ id: 1, content: 'Nota 1' })]);

    expect(component.etapa()).toBe('lista');
  });

  it('should filter anotations by search', () => {
    saveSession({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/students/my/responsible`).flush([]);

    component.selecionarAluno({ id: 5, name: 'Aluno A' });
    httpMock.expectOne(`${api_service}/notes/student/5`).flush([
      notaDTO({ id: 1, content: 'Ótimo aluno', createdAt: '2024-01-01T12:00:00Z' }),
      notaDTO({ id: 2, content: 'Precisa melhorar', createdAt: '2024-01-02T12:00:00Z' }),
    ]);

    component.busca.set('melhorar');

    // As notas do flush são do professor → visíveis em anotacoesPais.
    expect(component.anotacoesProfessoresFiltradas().length).toBe(1);
    expect(component.anotacoesProfessoresFiltradas()[0].texto).toBe('Precisa melhorar');
  });

  it('should select anotacao', () => {
    saveSession({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/students/my/responsible`).flush([]);

    component.selecionarAluno({ id: 5, name: 'Aluno A' });
    httpMock.expectOne(`${api_service}/notes/student/5`).flush([
      notaDTO({ id: 1, content: 'Nota 1' })
    ]);

    component.selecionar(1);

    expect(component.selecionadaId()).toBe(1);
    expect(component.anotacaoSelecionada()?.id).toBe(1);
  });

  it('should mark anotacao as read', () => {
    saveSession({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/students/my/responsible`).flush([]);

    component.selecionarAluno({ id: 5, name: 'Aluno A' });
    httpMock.expectOne(`${api_service}/notes/student/5`).flush([
      notaDTO({ id: 1, content: 'Nota 1', authorRole: 'TEACHER' })
    ]);

    component.selecionar(1);

    // Responsável pode marcar anotação escrita por professor como lida.
    expect(component.podeMarcarComoLida()).toBeTrue();

    component.marcarComoLida();

    const req = httpMock.expectOne(`${api_service}/notes/1`);
    expect(req.request.method).toBe('PATCH');
    req.flush(null);

    // A escrita bem-sucedida sincroniza o cache local de forma imutável
    // (sem recarregar a lista do servidor): a nota aparece como lida.
    expect(TestBed.inject(NotesService).notes().find((n) => n.id === 1)?.lida).toBeTrue();
  });

  it('should bloquear submit duplicado de marcarComoLida enquanto pendente', () => {
    saveSession({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/students/my/responsible`).flush([]);

    component.selecionarAluno({ id: 5, name: 'Aluno A' });
    httpMock.expectOne(`${api_service}/notes/student/5`).flush([
      notaDTO({ id: 1, content: 'Nota 1', authorRole: 'TEACHER' })
    ]);

    component.selecionar(1);

    component.marcarComoLida();

    const req = httpMock.expectOne(`${api_service}/notes/1`);
    expect(component.atualizandoLida()).toBeTrue();

    // Segundo clique não pode disparar outra requisição.
    component.marcarComoLida();
    httpMock.expectNone(`${api_service}/notes/1`);

    req.flush(null);
    // Sem recarga: o cache é sincronizado imutavelmente via syncStatus.
    expect(TestBed.inject(NotesService).notes().find((n) => n.id === 1)?.lida).toBeTrue();

    expect(component.atualizandoLida()).toBeFalse();
  });

  it('should clear selection when closing view', () => {
    saveSession({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/students/my/responsible`).flush([]);

    component.selecionarAluno({ id: 5, name: 'Aluno A' });
    httpMock.expectOne(`${api_service}/notes/student/5`).flush([]);

    component.selecionar(1);
    component.fecharView();

    expect(component.selecionadaId()).toBeNull();
    expect(component.anotacaoSelecionada()).toBeNull();
  });

  it('atualizarTurmas deve recarregar turmas via subscription única', () => {
    saveSession({ token: 'fake-token', role: roleEnum.TEACHER });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.TEACHER });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/classrooms/my/teacher`).flush({ classrooms: [] });

    component.atualizarTurmas();
    const req = httpMock.expectOne(`${api_service}/classrooms/my/teacher`);
    req.flush({ classrooms: [{ id: 1, name: 'Turma A' }, { id: 2, name: 'Turma B' }] });

    expect(component.turmas().length).toBe(2);
  });

  it('deve exibir estado de carregamento enquanto as turmas são buscadas', () => {
    saveSession({ token: 'fake-token', role: roleEnum.TEACHER });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.TEACHER });
    // O effect que dispara a carga roda na detecção de alterações.
    fixture.detectChanges();
    fixture.detectChanges();

    expect(component.estadoTurmas()).toBe('loading');

    httpMock.expectOne(`${api_service}/classrooms/my/teacher`).flush({ classrooms: [] });
    fixture.detectChanges();

    expect(component.estadoTurmas()).toBe('loaded');
  });

  it('deve marcar estado de erro das turmas quando a requisição falha', () => {
    saveSession({ token: 'fake-token', role: roleEnum.TEACHER });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.TEACHER });
    fixture.detectChanges();

    httpMock
      .expectOne(`${api_service}/classrooms/my/teacher`)
      .flush('Erro', { status: 500, statusText: 'Server Error' });

    expect(component.estadoTurmas()).toBe('error');
  });

  it('deve marcar timeout no carregamento de alunos após o prazo', () => {
    saveSession({ token: 'fake-token', role: roleEnum.TEACHER });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.TEACHER });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/classrooms/my/teacher`).flush({ classrooms: [] });

    jasmine.clock().install();
    try {
      component.selecionarTurma({ id: 1, name: 'Turma A' });
      httpMock.expectOne(`${api_service}/classrooms/1/students`);

      jasmine.clock().tick(DATA_LOAD_TIMEOUT_MS + 1);

      expect(component.estadoAlunos()).toBe('timeout');
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('deve cancelar a requisição de alunos da turma A ao selecionar a turma B com A pendente', () => {
    saveSession({ token: 'fake-token', role: roleEnum.TEACHER });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.TEACHER });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/classrooms/my/teacher`).flush({ classrooms: [] });

    // 1) Seleciona turma A e captura a requisição SEM responder (pendente).
    component.selecionarTurma({ id: 1, name: 'Turma A' });
    const reqA = httpMock.expectOne(`${api_service}/classrooms/1/students`);

    // 2) Com A ainda pendente, seleciona a turma B. O switchMap desassina
    //    a inscrição de A: a requisição fica CANCELADA de verdade.
    component.selecionarTurma({ id: 2, name: 'Turma B' });
    expect(reqA.cancelled).toBeTrue();

    // 3) Responde apenas B e verifica o conteúdo REAL (IDs e nomes) —
    //    não apenas o tamanho da lista.
    const reqB = httpMock.expectOne(`${api_service}/classrooms/2/students`);
    reqB.flush({
      students: [
        { id: 7, name: 'Aluno B1', gender: 'MALE' },
        { id: 8, name: 'Aluno B2', gender: 'F' },
      ],
    });
    fixture.detectChanges();

    expect(component.turmaSelecionada()).toEqual({ id: 2, name: 'Turma B' });
    expect(component.alunos()).toEqual([
      { id: 7, name: 'Aluno B1', gender: 'M' },
      { id: 8, name: 'Aluno B2', gender: 'F' },
    ]);
    // Conteúdo do cache do StudentsService: exatamente os alunos de B —
    // dados de A nunca entraram no cache.
    expect(TestBed.inject(StudentsService).students()).toEqual([
      { id: 7, name: 'Aluno B1', gender: 'M' },
      { id: 8, name: 'Aluno B2', gender: 'F' },
    ]);
    expect(component.etapa()).toBe('aluno');
  });

  it('deve descartar resposta obsoleta de anotações ao selecionar novo aluno', () => {
    saveSession({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/students/my/responsible`).flush([]);

    // Seleciona o aluno A e dispara a requisição de anotações (pendente).
    component.selecionarAluno({ id: 5, name: 'Aluno A' });
    const reqA = httpMock.expectOne(`${api_service}/notes/student/5`);

    // Sem responder, seleciona o aluno B: o switchMap cancela a inscrição
    // da requisição obsoleta de A e dispara a nova.
    component.selecionarAluno({ id: 6, name: 'Aluno B' });
    const reqB = httpMock.expectOne(`${api_service}/notes/student/6`);
    reqB.flush([notaDTO({ id: 2, content: 'Nota B', studentId: 6, studentName: 'Aluno B' })]);
    fixture.detectChanges();

    // A inscrição do switchMap foi cancelada: a requisição de A está marcada
    // como cancelada e o estado reflete apenas a seleção de B.
    expect(reqA.cancelled).toBeTrue();
    expect(component.alunoSelecionado()?.id).toBe(6);
    expect(component.etapa()).toBe('lista');
    // A seleção de B resetou a seleção de nota do aluno A.
    expect(component.selecionadaId()).toBeNull();
    expect(component.anotacaoSelecionada()).toBeNull();
  });

  it('deve cancelar a leitura de anotações em voo quando o usuário volta para alunos antes da resposta', () => {
    saveSession({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/students/my/responsible`).flush([
      { id: 5, name: 'Aluno A', gender: 'MALE' },
    ]);

    // Seleciona o aluno e dispara a requisição de anotações (pendente).
    component.selecionarAluno({ id: 5, name: 'Aluno A' });
    const req = httpMock.expectOne(`${api_service}/notes/student/5`);

    // Volta para a lista de alunos antes da resposta: o takeUntil do
    // fluxo desassina a inscrição e a requisição fica cancelada.
    component.voltarAluno();
    fixture.detectChanges();

    expect(req.cancelled).toBeTrue();
    expect(component.etapa()).toBe('aluno');
    expect(component.alunoSelecionado()).toBeNull();
    expect(component.estadoAnotacoes()).toBe('idle');

    // O cache do NotesService não recebe dados obsoletos: o tap() só
    // executa se a resposta chegar, e ela foi cancelada.
    expect(TestBed.inject(NotesService).notes().length).toBe(0);
  });

  describe('marcar como lida — sincronização de dados vs. apresentação', () => {
    beforeEach(() => {
      saveSession({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
      authService['_session'].set({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
      fixture.detectChanges();
      httpMock.expectOne(`${api_service}/students/my/responsible`).flush([
        { id: 5, name: 'Aluno A', gender: 'MALE' },
        { id: 6, name: 'Aluno B', gender: 'F' },
      ]);
      component.selecionarAluno({ id: 5, name: 'Aluno A' });
      httpMock.expectOne(`${api_service}/notes/student/5`).flush([
        notaDTO({ id: 1, content: 'Nota A1', authorRole: 'TEACHER' }),
      ]);
      component.selecionar(1);
    });

    it('deve manter o cache consistente quando o detalhe é fechado antes da resposta', () => {
      // Dispara a escrita e fecha o detalhe ANTES da resposta.
      component.marcarComoLida();
      const req = httpMock.expectOne(`${api_service}/notes/1`);
      component.fecharView();

      req.flush(null);

      // DADOS sincronizados mesmo sem contexto: a nota está lida na lista.
      expect(TestBed.inject(NotesService).notes().find((n) => n.id === 1)?.lida).toBeTrue();
      // O fechamento NÃO é reaberto automaticamente pela resposta.
      expect(component.selecionadaId()).toBeNull();
      expect(component.anotacaoSelecionada()).toBeNull();
    });

    it('deve sincronizar o cache sem abrir feedback sobre a seleção de outro aluno', () => {
      // Dispara a escrita para a nota de A e troca para o aluno B com a
      // escrita A AINDA pendente. Como a troca de contexto é bloqueada
      // durante escrita pendente, o contexto de A permanece válido até a
      // resposta — o sucesso abre o feedback correto e não corrompe B.
      component.marcarComoLida();
      const req = httpMock.expectOne(`${api_service}/notes/1`);
      expect(component.atualizandoLida()).toBeTrue();

      // Troca de contexto bloqueada enquanto a escrita está pendente.
      component.selecionarAluno({ id: 6, name: 'Aluno B' });
      expect(component.alunoSelecionado()?.id).toBe(5);
      httpMock.expectNone(`${api_service}/notes/student/6`);

      req.flush(null);
      fixture.detectChanges();

      // Contexto de A permaneceu: o feedback de sucesso é legítimo.
      expect(TestBed.inject(NotesService).notes().find((n) => n.id === 1)?.lida).toBeTrue();
      expect(component.atualizandoLida()).toBeFalse();

      // Agora a escrita terminou: a troca para B é permitida e B carrega
      // intacto (a resposta de A não interfere em nenhum dado de B).
      component.selecionarAluno({ id: 6, name: 'Aluno B' });
      httpMock.expectOne(`${api_service}/notes/student/6`).flush([
        notaDTO({ id: 2, content: 'Nota B1', studentId: 6, studentName: 'Aluno B', authorRole: 'TEACHER' }),
      ]);
      component.selecionar(2);
      fixture.detectChanges();

      expect(component.alunoSelecionado()?.id).toBe(6);
      expect(component.selecionadaId()).toBe(2);
      expect(component.anotacaoSelecionada()?.texto).toBe('Nota B1');
      expect(TestBed.inject(NotesService).notes().find((n) => n.id === 2)?.lida).toBeFalse();
    });

    it('não deve atualizar o cache quando a escrita falha', () => {
      component.marcarComoLida();
      const req = httpMock.expectOne(`${api_service}/notes/1`);
      req.flush('Erro', { status: 500, statusText: 'Server Error' });

      // Falha HTTP: o cache NÃO é atualizado incorretamente.
      expect(TestBed.inject(NotesService).notes().find((n) => n.id === 1)?.lida).toBeFalse();
      // A flag de submit duplicado é limpa no erro.
      expect(component.atualizandoLida()).toBeFalse();
    });

    it('deve transicionar loading → loaded após atualização manual', () => {
      expect(component.estadoAnotacoes()).toBe('loaded');

      component.atualizarAnotacoes();
      expect(component.estadoAnotacoes()).toBe('loading');

      httpMock.expectOne(`${api_service}/notes/student/5`).flush([
        notaDTO({ id: 1, content: 'Nota A1 v2', authorRole: 'TEACHER' }),
      ]);
      fixture.detectChanges();

      expect(component.estadoAnotacoes()).toBe('loaded');
      // Não re-navegou: segue na lista com a mesma seleção.
      expect(component.etapa()).toBe('lista');
      expect(component.selecionadaId()).toBe(1);
    });
  });

  describe('feedback visual de carregamento — conteúdo do DOM renderizado', () => {
    beforeEach(() => {
      saveSession({ token: 'fake-token', role: roleEnum.TEACHER });
      authService['_session'].set({ token: 'fake-token', role: roleEnum.TEACHER });
      fixture.detectChanges();
      httpMock.expectOne(`${api_service}/classrooms/my/teacher`).flush({
        classrooms: [{ id: 1, name: 'Turma A' }],
      });
      fixture.detectChanges();
    });

    /** Busca o elemento de feedback renderizado no DOM. */
    function feedbackEl(): HTMLElement | null {
      return (fixture.nativeElement as HTMLElement).querySelector('.data-feedback');
    }

    /** Busca um botão pelo texto renderizado no DOM. */
    function buttonByText(text: string): HTMLButtonElement | undefined {
      return Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('button'),
      ).find((b) => (b as HTMLButtonElement).textContent?.trim() === text);
    }

    it('loading de alunos visível no DOM imediatamente após selecionar a turma', () => {
      // Seleciona a turma: estadoAlunos vira 'loading' ANTES da resposta.
      component.selecionarTurma({ id: 1, name: 'Turma A' });
      fixture.detectChanges();

      // O DOM renderizado mostra o feedback de carregamento (não só o
      // signal): spinner + mensagem "Carregando dados..." no estágio aluno.
      const fb = feedbackEl();
      expect(fb).toBeTruthy();
      expect(fb!.querySelector('.spinner-border')).toBeTruthy();
      expect(fb!.textContent).toContain('Carregando dados...');
      // O seletor de alunos ainda NÃO está renderizado.
      expect((fixture.nativeElement as HTMLElement).querySelector('app-selecionar-aluno')).toBeNull();

      // Sucesso: a lista de alunos é renderizada e o feedback some.
      httpMock.expectOne(`${api_service}/classrooms/1/students`).flush({
        students: [{ id: 5, name: 'Aluno A' }],
      });
      fixture.detectChanges();
      expect(component.estadoAlunos()).toBe('loaded');
      expect(feedbackEl()).toBeNull();
      expect((fixture.nativeElement as HTMLElement).querySelector('app-selecionar-aluno')).toBeTruthy();
    });

    it('loading de anotações visível no DOM imediatamente após selecionar o aluno', () => {
      // Carrega alunos da turma e chega na etapa aluno.
      component.selecionarTurma({ id: 1, name: 'Turma A' });
      httpMock.expectOne(`${api_service}/classrooms/1/students`).flush({
        students: [{ id: 5, name: 'Aluno A' }],
      });
      fixture.detectChanges();
      expect(component.etapa()).toBe('aluno');
      expect(feedbackEl()).toBeNull();

      // Seleciona o aluno: estadoAnotacoes vira 'loading' antes da resposta.
      component.selecionarAluno({ id: 5, name: 'Aluno A' });
      fixture.detectChanges();

      // A etapa JÁ avançou para 'lista' (feedback visível durante o voo);
      // estadoAnotacoes 'loading' mantém o spinner renderizado.
      expect(component.estadoAnotacoes()).toBe('loading');
      const fb = feedbackEl();
      expect(fb).toBeTruthy();
      expect(fb!.querySelector('.spinner-border')).toBeTruthy();
      expect(fb!.textContent).toContain('Carregando dados...');

      // Sucesso: estado vira 'loaded' e o feedback some do DOM.
      httpMock.expectOne(`${api_service}/notes/student/5`).flush([]);
      fixture.detectChanges();
      expect(component.estadoAnotacoes()).toBe('loaded');
      expect(feedbackEl()).toBeNull();
    });

    it('DOM exibe a lista de alunos após o sucesso do carregamento', () => {
      component.selecionarTurma({ id: 1, name: 'Turma A' });
      httpMock.expectOne(`${api_service}/classrooms/1/students`).flush({
        students: [{ id: 5, name: 'Aluno A' }],
      });
      fixture.detectChanges();

      expect(component.etapa()).toBe('aluno');
      // Sem feedback pendente e com o seletor de alunos renderizado.
      expect(feedbackEl()).toBeNull();
      expect((fixture.nativeElement as HTMLElement).querySelector('app-selecionar-aluno')).toBeTruthy();
    });

    it('DOM exibe estado de erro após falha no carregamento de alunos', () => {
      component.selecionarTurma({ id: 1, name: 'Turma A' });
      httpMock
        .expectOne(`${api_service}/classrooms/1/students`)
        .flush('Erro', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      const fb = feedbackEl();
      expect(fb).toBeTruthy();
      expect(fb!.querySelector('.spinner-border')).toBeNull(); // sem spinner
      expect(fb!.textContent).toContain('Não foi possível carregar os dados.');
      expect(fb!.querySelector('button')).toBeTruthy(); // botão retry
    });

    it('DOM exibe estado de timeout após o prazo no carregamento de alunos', () => {
      // O clock fake precisa estar instalado ANTES de selecionar a turma:
      // o operador `timeout(DATA_LOAD_TIMEOUT_MS)` agenda no scheduler no
      // momento da assinatura. O clock padrão avança em tempo real, então
      // a janela do timeout expiraria de forma não determinística.
      jasmine.clock().install();
      try {
        component.selecionarTurma({ id: 1, name: 'Turma A' });
        const req = httpMock.expectOne(`${api_service}/classrooms/1/students`);
        fixture.detectChanges();

        // O estado intermediário é loading (feedback já renderizado).
        const fbLoading = feedbackEl();
        expect(fbLoading).toBeTruthy();
        expect(fbLoading!.textContent).toContain('Carregando dados...');

        // Prazo esgota: o estado vira 'timeout' e o feedback de timeout é
        // renderizado no DOM (mensagem + botão retry).
        jasmine.clock().tick(DATA_LOAD_TIMEOUT_MS + 1);
        fixture.detectChanges();

        expect(component.estadoAlunos()).toBe('timeout');
        const fb = feedbackEl();
        expect(fb).toBeTruthy();
        expect(fb!.textContent).toContain('O tempo de espera se esgotou.');
        expect(fb!.querySelector('button')).toBeTruthy(); // botão retry

        // O timeout do RxJS cancelou a requisição original (takeUntil dentro
        // do switchMap): o HttpClientTestingModule a removeu da fila, então
        // não há mais requisições pendentes para o verify() final.
        expect(req.cancelled).toBeTrue();
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('DOM exibe o botão Voltar para turmas durante carregamento, erro e timeout dos alunos', () => {
      // Carregamento pendente.
      component.selecionarTurma({ id: 1, name: 'Turma A' });
      fixture.detectChanges();
      expect(buttonByText('Voltar para turmas')).toBeTruthy();

      // Sucesso remove o botão (o seletor de alunos tem seu próprio voltar).
      httpMock.expectOne(`${api_service}/classrooms/1/students`).flush({
        students: [{ id: 5, name: 'Aluno A' }],
      });
      fixture.detectChanges();
      expect(buttonByText('Voltar para turmas')).toBeUndefined();

      // Erro: o retorno volta a ficar disponível.
      component.atualizarAlunos();
      fixture.detectChanges();
      httpMock
        .expectOne(`${api_service}/classrooms/1/students`)
        .flush('Erro', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();
      expect(buttonByText('Voltar para turmas')).toBeTruthy();

      // O retorno reutiliza voltarTurma(): etapa volta para turmas.
      buttonByText('Voltar para turmas')!.click();
      fixture.detectChanges();
      expect(component.etapa()).toBe('turma');
    });

    it('DOM exibe o botão Voltar aos alunos durante carregamento e erro das anotações', () => {
      component.selecionarTurma({ id: 1, name: 'Turma A' });
      httpMock.expectOne(`${api_service}/classrooms/1/students`).flush({
        students: [{ id: 5, name: 'Aluno A' }],
      });
      fixture.detectChanges();

      // Seleciona o aluno: carregamento das anotações pendente — o retorno
      // para a etapa anterior já está disponível no DOM.
      component.selecionarAluno({ id: 5, name: 'Aluno A' });
      fixture.detectChanges();
      expect(component.estadoAnotacoes()).toBe('loading');
      expect(buttonByText('Voltar aos alunos')).toBeTruthy();

      // Erro no carregamento: o retorno permanece disponível.
      httpMock
        .expectOne(`${api_service}/notes/student/5`)
        .flush('Erro', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();
      expect(buttonByText('Voltar aos alunos')).toBeTruthy();

      // O retorno reutiliza voltarAluno(): etapa volta para alunos.
      buttonByText('Voltar aos alunos')!.click();
      fixture.detectChanges();
      expect(component.etapa()).toBe('aluno');
    });

    it('DOM não exibe o botão Voltar dos alunos para turmas quando o perfil é responsável', () => {
      // Perfil responsável não possui etapa anterior (turmas).
      saveSession({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
      authService['_session'].set({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
      fixture.detectChanges();
      httpMock
        .expectOne(`${api_service}/students/my/responsible`)
        .flush([{ id: 5, name: 'Aluno A', gender: 'MALE' }]);
      fixture.detectChanges();

      expect(component.etapa()).toBe('aluno');
      expect(buttonByText('Voltar para turmas')).toBeUndefined();
      expect((fixture.nativeElement as HTMLElement).querySelector('app-selecionar-aluno')).toBeTruthy();
    });

    it('DOM exibe mensagem de lista vazia quando o aluno não tem anotações', () => {
      component.selecionarTurma({ id: 1, name: 'Turma A' });
      httpMock.expectOne(`${api_service}/classrooms/1/students`).flush({
        students: [{ id: 5, name: 'Aluno A' }],
      });
      fixture.detectChanges();

      component.selecionarAluno({ id: 5, name: 'Aluno A' });
      httpMock.expectOne(`${api_service}/notes/student/5`).flush([]);
      fixture.detectChanges();

      expect(component.etapa()).toBe('lista');
      expect(feedbackEl()).toBeNull();
      // Conteúdo REAL do DOM: mensagem de lista vazia renderizada.
      const host = fixture.nativeElement as HTMLElement;
      expect(host.textContent).toContain('Nenhuma anotação encontrada.');
    });
  });
});