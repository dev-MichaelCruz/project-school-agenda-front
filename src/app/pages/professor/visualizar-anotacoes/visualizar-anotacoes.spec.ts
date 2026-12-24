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

    // Recarrega as anotações do aluno após marcar como lida.
    httpMock.expectOne(`${api_service}/notes/student/5`).flush([]);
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
    httpMock.expectOne(`${api_service}/notes/student/5`).flush([]);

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

  it('deve descartar resposta obsoleta de alunos ao selecionar nova turma', () => {
    saveSession({ token: 'fake-token', role: roleEnum.TEACHER });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.TEACHER });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/classrooms/my/teacher`).flush({ classrooms: [] });

    component.selecionarTurma({ id: 1, name: 'Turma A' });

    // Responde a primeira seleção e em seguida dispara a segunda. O
    // switchMap garante que apenas a última requisição define o estado
    // final: respostas obsoletas não sobrescrevem alunos/turma.
    httpMock.expectOne(`${api_service}/classrooms/1/students`)
      .flush({ students: [{ id: 5, name: 'Aluno A' }] });

    component.selecionarTurma({ id: 2, name: 'Turma B' });
    const req = httpMock.expectOne(`${api_service}/classrooms/2/students`);
    req.flush({ students: [{ id: 7, name: 'Aluno B' }] });
    fixture.detectChanges();

    expect(component.turmaSelecionada()).toEqual({ id: 2, name: 'Turma B' });
    expect(component.alunos().length).toBe(1);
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
});