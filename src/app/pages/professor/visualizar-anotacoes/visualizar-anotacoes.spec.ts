import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { VisualizarAnotacoesComponent } from './visualizar-anotacoes';
import { AuthService } from '../../../services/auth.service';
import { roleEnum } from '../../../types/role';
import { api_service } from '../../../services/base-url';

/** Faz login para definir o papel (e dispara os efeitos do componente). */
function loginAs(authService: AuthService): void {
  authService.login('a@b.com', 'senha').subscribe();
}

function noteDto(id: number, authorRole: string) {
  return {
    id,
    studentId: 7,
    studentName: 'Aluno',
    authorId: id,
    authorName: 'Autor',
    authorRole,
    title: 'Anotação',
    content: `Nota ${id}`,
    type: 'BEHAVIOR',
    status: 'OPEN',
    visibleToResponsible: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    images: [],
  };
}

describe('VisualizarAnotacoesComponent', () => {
  let component: VisualizarAnotacoesComponent;
  let fixture: ComponentFixture<VisualizarAnotacoesComponent>;
  let httpMock: HttpTestingController;
  let authService: AuthService;

  beforeEach(async () => {
    sessionStorage.clear();

    await TestBed.configureTestingModule({
      imports: [VisualizarAnotacoesComponent],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(VisualizarAnotacoesComponent);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
  });

  afterEach(() => {
    sessionStorage.clear();
    httpMock.verify();
  });

  it('should create', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  it('deve iniciar na etapa de seleção de turma', () => {
    fixture.detectChanges();
    expect(component.etapa()).toBe('turma');
    expect(component.anotacaoSelecionada()).toBeNull();
  });

  it('deve carregar as turmas quando o papel é professor', () => {
    fixture.detectChanges();
    loginAs(authService);

    httpMock.expectOne(`${api_service}/auth/login`).flush({ token: 'jwt', role: roleEnum.TEACHER });
    fixture.detectChanges();

    const req = httpMock.expectOne(`${api_service}/classrooms/my/teacher`);
    expect(req.request.method).toBe('GET');
    req.flush({ teacherId: 1, teacherName: 'Prof', classrooms: [{ id: 1, name: 'Turma A' }] });
    fixture.detectChanges();

    expect(component.turmas().length).toBe(1);
  });

  it('deve pular a seleção de turma quando o papel é responsável', () => {
    fixture.detectChanges();
    loginAs(authService);

    httpMock.expectOne(`${api_service}/auth/login`).flush({ token: 'jwt', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();

    expect(component.etapa()).toBe('aluno');

    const req = httpMock.expectOne(`${api_service}/students/my/responsible`);
    req.flush([]);
  });

  it('deve carregar e classificar as anotações do aluno selecionado', () => {
    fixture.detectChanges();

    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });
    fixture.detectChanges();

    const req = httpMock.expectOne(`${api_service}/notes/student/7`);
    expect(req.request.method).toBe('GET');
    req.flush([
      noteDto(1, roleEnum.RESPONSIBLE),
      noteDto(2, roleEnum.TEACHER),
    ]);
    fixture.detectChanges();

    expect(component.etapa()).toBe('lista');
    expect(component.anotacoes().map((n) => n.id)).toEqual([1]);
    expect(component.anotacoesPais().map((n) => n.id)).toEqual([2]);
  });

  it('deve filtrar as anotações pela busca', () => {
    fixture.detectChanges();

    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });
    fixture.detectChanges();

    httpMock
      .expectOne(`${api_service}/notes/student/7`)
      .flush([noteDto(1, roleEnum.RESPONSIBLE), noteDto(2, roleEnum.TEACHER)]);
    fixture.detectChanges();

    component.busca.set('Nota 1');
    fixture.detectChanges();

    expect(component.anotacoesFiltradas().map((n) => n.id)).toEqual([1]);
  });

  it('deve exibir a anotação selecionada', () => {
    fixture.detectChanges();

    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });
    fixture.detectChanges();

    httpMock
      .expectOne(`${api_service}/notes/student/7`)
      .flush([noteDto(1, roleEnum.RESPONSIBLE)]);
    fixture.detectChanges();

    component.selecionar(1);
    expect(component.anotacaoSelecionada()?.id).toBe(1);

    component.fecharView();
    expect(component.anotacaoSelecionada()).toBeNull();
  });

  it('não deve permitir marcar como lida a própria anotação', () => {
    fixture.detectChanges();

    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });
    fixture.detectChanges();

    httpMock
      .expectOne(`${api_service}/notes/student/7`)
      .flush([noteDto(1, roleEnum.TEACHER)]);
    fixture.detectChanges();

    // Sem papel logado (ou anotação do mesmo autor), não pode marcar.
    component.selecionar(1);
    expect(component.podeMarcarComoLida()).toBe(false);

  });

  it('não deve permitir marcar como lida a própria anotação com papel logado', () => {
    fixture.detectChanges();
    loginAs(authService);
    httpMock
      .expectOne(`${api_service}/auth/login`)
      .flush({ token: 'jwt', role: roleEnum.TEACHER });
    fixture.detectChanges();
    httpMock
      .expectOne(`${api_service}/classrooms/my/teacher`)
      .flush({ teacherId: 1, teacherName: 'Prof', classrooms: [] });
    fixture.detectChanges();

    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });
    fixture.detectChanges();

    httpMock
      .expectOne(`${api_service}/notes/student/7`)
      .flush([noteDto(1, roleEnum.TEACHER)]);
    fixture.detectChanges();

    component.selecionar(1);
    expect(component.podeMarcarComoLida()).toBe(false);
  });

  it('deve permitir marcar como lida quando o papel difere do autor', () => {
    fixture.detectChanges();
    loginAs(authService);
    httpMock
      .expectOne(`${api_service}/auth/login`)
      .flush({ token: 'jwt', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/students/my/responsible`).flush([]);
    fixture.detectChanges();

    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });
    fixture.detectChanges();

    httpMock
      .expectOne(`${api_service}/notes/student/7`)
      .flush([noteDto(1, roleEnum.TEACHER)]);
    fixture.detectChanges();

    component.selecionar(1);
    expect(component.podeMarcarComoLida()).toBe(true);
  });

  it('não deve chamar a API ao marcar como lida sem anotação selecionada', () => {
    fixture.detectChanges();
    component.marcarComoLida();
    httpMock.expectNone(`${api_service}/notes/1`);
  });

  it('deve marcar como lida e atualizar as listas', () => {
    fixture.detectChanges();
    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });
    fixture.detectChanges();

    httpMock
      .expectOne(`${api_service}/notes/student/7`)
      .flush([noteDto(1, roleEnum.RESPONSIBLE)]);
    fixture.detectChanges();

    component.selecionar(1);
    component.marcarComoLida();

    const req = httpMock.expectOne(`${api_service}/notes/1`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body.status).toBe('RESOLVED');
    req.flush(null);
    fixture.detectChanges();

    expect(component.anotacoes().find((n) => n.id === 1)?.lida).toBe(true);
  });

  it('deve marcar como lida anotação do professor e atualizar anotacoesPais', () => {
    fixture.detectChanges();
    loginAs(authService);
    httpMock
      .expectOne(`${api_service}/auth/login`)
      .flush({ token: 'jwt', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/students/my/responsible`).flush([]);
    fixture.detectChanges();

    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });
    fixture.detectChanges();

    httpMock
      .expectOne(`${api_service}/notes/student/7`)
      .flush([noteDto(2, roleEnum.TEACHER)]);
    fixture.detectChanges();

    component.selecionar(2);
    component.marcarComoLida();

    const req = httpMock.expectOne(`${api_service}/notes/2`);
    expect(req.request.method).toBe('PATCH');
    req.flush(null);
    fixture.detectChanges();

    expect(component.anotacoesPais().find((n) => n.id === 2)?.lida).toBe(true);
  });

  it('deve voltar para a etapa de aluno e limpar a seleção', () => {
    fixture.detectChanges();

    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });
    fixture.detectChanges();

    httpMock
      .expectOne(`${api_service}/notes/student/7`)
      .flush([]);
    fixture.detectChanges();

    component.selecionar(1);
    component.voltarAluno();

    expect(component.alunoSelecionado()).toBeNull();
    expect(component.selecionadaId()).toBeNull();
    expect(component.etapa()).toBe('aluno');
  });

  it('deve abrir modal de erro quando as anotações falham ao carregar', () => {
    fixture.detectChanges();
    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });
    fixture.detectChanges();

    httpMock
      .expectOne(`${api_service}/notes/student/7`)
      .flush('erro', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(component.modalTitulo()).toBe('Erro');
    expect(component.modalMensagem()).toBe('Não foi possível carregar as anotações.');
  });

  it('deve selecionar turma, carregar alunos e avançar para a etapa de aluno', () => {
    fixture.detectChanges();
    loginAs(authService);
    httpMock
      .expectOne(`${api_service}/auth/login`)
      .flush({ token: 'jwt', role: roleEnum.TEACHER });
    fixture.detectChanges();

    const classroomsReq = httpMock.expectOne(`${api_service}/classrooms/my/teacher`);
    classroomsReq.flush({
      teacherId: 1,
      teacherName: 'Prof',
      classrooms: [{ id: 5, name: 'Turma B' }],
    });
    fixture.detectChanges();

    component.selecionarTurma({ id: 5, name: 'Turma B' });

    const studentsReq = httpMock.expectOne(`${api_service}/classrooms/5/students`);
    expect(studentsReq.request.method).toBe('GET');
    studentsReq.flush({
      classroomId: 5,
      classroomName: 'Turma B',
      students: [
        { id: 3, name: 'Ana', gender: 'F', classroomId: 5, classroomName: 'Turma B', userId: 9, responsibleId: 1, responsibleName: 'Mãe', emails: [] },
      ],
    });
    fixture.detectChanges();

    expect(component.turmaSelecionada()).toEqual({ id: 5, name: 'Turma B' });
    expect(component.alunoSelecionado()).toBeNull();
    expect(component.etapa()).toBe('aluno');
  });

  it('deve abrir modal de erro quando os alunos da turma falham', () => {
    fixture.detectChanges();

    component.selecionarTurma({ id: 5, name: 'Turma B' });

    httpMock
      .expectOne(`${api_service}/classrooms/5/students`)
      .flush('erro', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(component.modalTitulo()).toBe('Erro');
    expect(component.modalMensagem()).toBe('Não foi possível carregar os alunos da turma.');
  });

  it('deve atualizar as turmas e abrir modal de erro quando falham', () => {
    fixture.detectChanges();
    loginAs(authService);
    httpMock
      .expectOne(`${api_service}/auth/login`)
      .flush({ token: 'jwt', role: roleEnum.TEACHER });
    fixture.detectChanges();
    httpMock
      .expectOne(`${api_service}/classrooms/my/teacher`)
      .flush({ teacherId: 1, teacherName: 'Prof', classrooms: [] });

    component.atualizarTurmas();

    httpMock
      .expectOne(`${api_service}/classrooms/my/teacher`)
      .flush('erro', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(component.modalTitulo()).toBe('Erro');
    expect(component.modalMensagem()).toBe('Não foi possível atualizar as turmas.');
  });

  it('deve atualizar os alunos do responsável e abrir modal em erro', () => {
    fixture.detectChanges();
    loginAs(authService);
    httpMock
      .expectOne(`${api_service}/auth/login`)
      .flush({ token: 'jwt', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/students/my/responsible`).flush([]);

    component.atualizarAlunos();

    httpMock
      .expectOne(`${api_service}/students/my/responsible`)
      .flush('erro', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(component.modalTitulo()).toBe('Erro');
    expect(component.modalMensagem()).toBe('Não foi possível atualizar os alunos.');
  });

  it('deve atualizar os alunos da turma selecionada (professor)', () => {
    fixture.detectChanges();
    loginAs(authService);
    httpMock
      .expectOne(`${api_service}/auth/login`)
      .flush({ token: 'jwt', role: roleEnum.TEACHER });
    fixture.detectChanges();
    httpMock
      .expectOne(`${api_service}/classrooms/my/teacher`)
      .flush({ teacherId: 1, teacherName: 'Prof', classrooms: [] });

    component.turmaSelecionada.set({ id: 8, name: 'Turma C' });
    component.atualizarAlunos();

    const req = httpMock.expectOne(`${api_service}/classrooms/8/students`);
    expect(req.request.method).toBe('GET');
    req.flush({ classroomId: 8, classroomName: 'Turma C', students: [] });
  });

  it('não deve chamar a API ao atualizar alunos sem turma (professor)', () => {
    fixture.detectChanges();
    loginAs(authService);
    httpMock
      .expectOne(`${api_service}/auth/login`)
      .flush({ token: 'jwt', role: roleEnum.TEACHER });
    fixture.detectChanges();
    httpMock
      .expectOne(`${api_service}/classrooms/my/teacher`)
      .flush({ teacherId: 1, teacherName: 'Prof', classrooms: [] });

    component.turmaSelecionada.set(null);
    component.atualizarAlunos();

    httpMock.expectNone(`${api_service}/classrooms/undefined/students`);
  });

  it('deve voltar para a etapa de turma quando o papel é professor', () => {
    fixture.detectChanges();
    loginAs(authService);
    httpMock
      .expectOne(`${api_service}/auth/login`)
      .flush({ token: 'jwt', role: roleEnum.TEACHER });
    fixture.detectChanges();
    httpMock
      .expectOne(`${api_service}/classrooms/my/teacher`)
      .flush({ teacherId: 1, teacherName: 'Prof', classrooms: [] });

    component.voltarTurma();
    expect(component.etapa()).toBe('turma');
  });

  it('não deve voltar para a etapa de turma quando o papel é responsável', () => {
    fixture.detectChanges();
    loginAs(authService);
    httpMock
      .expectOne(`${api_service}/auth/login`)
      .flush({ token: 'jwt', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/students/my/responsible`).flush([]);

    component.voltarTurma();
    expect(component.etapa()).toBe('aluno');
  });

  it('deve recarregar as anotações ao atualizar', () => {
    fixture.detectChanges();
    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/notes/student/7`).flush([]);

    component.atualizarAnotacoes();
    fixture.detectChanges(); // atualizacao é um effect que recarrega as anotações

    const req = httpMock.expectOne(`${api_service}/notes/student/7`);
    expect(req.request.method).toBe('GET');
    req.flush([]);
  });

  it('deve abrir modal de erro quando marcar como lida falha', () => {
    fixture.detectChanges();
    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/notes/student/7`).flush([noteDto(1, roleEnum.RESPONSIBLE)]);
    fixture.detectChanges();

    component.selecionar(1);
    component.marcarComoLida();

    httpMock
      .expectOne(`${api_service}/notes/1`)
      .flush('erro', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(component.modalTitulo()).toBe('Erro');
    expect(component.modalMensagem()).toBe('Não foi possível marcar a anotação como lida.');
  });

  it('deve fechar e abrir o modal via instância Bootstrap', () => {
    const show = jasmine.createSpy('show');
    const hide = jasmine.createSpy('hide');
    class FakeModal {
      show = show;
      hide = hide;
    }
    (globalThis as any).bootstrap = { Modal: FakeModal };

    try {
      fixture.detectChanges(); // ngAfterViewInit cria a instância do modal

      component.abrirModal('Erro', 'falhou');
      expect(component.modalTitulo()).toBe('Erro');
      expect(show).toHaveBeenCalled();

      component.fecharModal();
      expect(hide).toHaveBeenCalled();
    } finally {
      delete (globalThis as any).bootstrap;
    }
  });
});
