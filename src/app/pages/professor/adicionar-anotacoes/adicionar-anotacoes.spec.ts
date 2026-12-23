import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { AdicionarAnotacoes } from './adicionar-anotacoes';
import { AuthService } from '../../../services/auth.service';
import { roleEnum } from '../../../types/role';
import { api_service } from '../../../services/base-url';

describe('AdicionarAnotacoes', () => {
  let component: AdicionarAnotacoes;
  let fixture: ComponentFixture<AdicionarAnotacoes>;
  let httpMock: HttpTestingController;
  let authService: AuthService;

  beforeEach(async () => {
    sessionStorage.clear();

    await TestBed.configureTestingModule({
      imports: [AdicionarAnotacoes],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(AdicionarAnotacoes);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
  });

  afterEach(() => {
    sessionStorage.clear();
    httpMock.verify();
    document.body.classList.remove('modal-open');
  });

  it('should create', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  it('deve iniciar na etapa de seleção de turma', () => {
    fixture.detectChanges();
    expect(component.etapa()).toBe('turma');
    expect(component.turmaSelecionada()).toBeNull();
    expect(component.alunoSelecionado()).toBeNull();
  });

  it('deve carregar as turmas quando o papel é professor', () => {
    authService.login('a@b.com', 'senha').subscribe();

    const req = httpMock.expectOne(`${api_service}/auth/login`);
    req.flush({ token: 'jwt', role: roleEnum.TEACHER });
    fixture.detectChanges();

    const turmasReq = httpMock.expectOne(`${api_service}/classrooms/my/teacher`);
    expect(turmasReq.request.method).toBe('GET');
    turmasReq.flush({ teacherId: 1, teacherName: 'Prof', classrooms: [{ id: 1, name: 'Turma A' }] });
    fixture.detectChanges();

    expect(component.turmas().length).toBe(1);
  });

  it('deve pular a seleção de turma quando o papel é responsável', () => {
    authService.login('a@b.com', 'senha').subscribe();

    const req = httpMock.expectOne(`${api_service}/auth/login`);
    req.flush({ token: 'jwt', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();

    // Responsável não escolhe turma: vai direto para os próprios alunos.
    expect(component.etapa()).toBe('aluno');

    const alunosReq = httpMock.expectOne(`${api_service}/students/my/responsible`);
    expect(alunosReq.request.method).toBe('GET');
    alunosReq.flush([]);
  });

  it('deve avançar para a etapa de aluno ao selecionar uma turma', () => {
    fixture.detectChanges();

    component.selecionarTurma({ id: 1, name: 'Turma A' });
    fixture.detectChanges();

    const req = httpMock.expectOne(`${api_service}/classrooms/1/students`);
    expect(req.request.method).toBe('GET');
    req.flush({ students: [] });
    fixture.detectChanges();

    expect(component.turmaSelecionada()).toEqual({ id: 1, name: 'Turma A' });
    expect(component.etapa()).toBe('aluno');
  });

  it('deve voltar para a etapa de turma quando o papel é professor', () => {
    fixture.detectChanges();

    component.selecionarTurma({ id: 1, name: 'Turma A' });

    const req = httpMock.expectOne(`${api_service}/classrooms/1/students`);
    req.flush({ students: [] });

    component.voltarTurma();
    expect(component.etapa()).toBe('turma');
  });

  it('não deve permitir voltar para a etapa de turma quando o papel é responsável', () => {
    fixture.detectChanges();

    authService.login('a@b.com', 'senha').subscribe();

    const req = httpMock.expectOne(`${api_service}/auth/login`);
    req.flush({ token: 'jwt', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();

    component.voltarTurma();
    expect(component.etapa()).toBe('aluno');

    httpMock.expectOne(`${api_service}/students/my/responsible`).flush([]);
  });

  it('deve avançar para a etapa do formulário ao selecionar um aluno', () => {
    fixture.detectChanges();

    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });
    fixture.detectChanges();

    expect(component.alunoSelecionado()).toEqual({ id: 7, name: 'Aluno', gender: 'M' });
    expect(component.etapa()).toBe('form');
  });

  it('deve voltar para a etapa de aluno a partir do formulário', () => {
    fixture.detectChanges();

    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });
    fixture.detectChanges();

    component.voltarAluno();
    expect(component.etapa()).toBe('aluno');
  });

  it('deve salvar uma anotação não privada quando o papel é professor', () => {
    fixture.detectChanges();

    authService.login('a@b.com', 'senha').subscribe();

    const loginReq = httpMock.expectOne(`${api_service}/auth/login`);
    loginReq.flush({ token: 'jwt', role: roleEnum.TEACHER });

    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });

    component.salvarAnotacao({ texto: 'Ótimo desempenho', privado: false, imagem: null });

    const req = httpMock.expectOne(`${api_service}/notes`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body.get('studentId')).toBe('7');
    expect(req.request.body.get('content')).toBe('Ótimo desempenho');
    expect(req.request.body.get('visibleToResponsible')).toBe('true');
    req.flush(null);
  });

  it('deve forçar visibilidade para o responsável ao salvar com papel de responsável', () => {
    fixture.detectChanges();

    authService.login('a@b.com', 'senha').subscribe();

    const loginReq = httpMock.expectOne(`${api_service}/auth/login`);
    loginReq.flush({ token: 'jwt', role: roleEnum.RESPONSIBLE });

    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });

    // Responsável tenta marcar como privado: deve virar público para o professor.
    component.salvarAnotacao({ texto: 'Nota', privado: true, imagem: null });

    const req = httpMock.expectOne(`${api_service}/notes`);
    expect(req.request.body.get('visibleToResponsible')).toBe('true');
    req.flush(null);
  });

  it('não deve salvar nada quando não há aluno selecionado', () => {
    fixture.detectChanges();
    component.salvarAnotacao({ texto: 'Nota', privado: false, imagem: null });
    httpMock.expectNone(`${api_service}/notes`);
  });

  it('deve abrir modal de erro quando os alunos da turma falham ao carregar', () => {
    fixture.detectChanges();

    component.selecionarTurma({ id: 1, name: 'Turma A' });
    httpMock
      .expectOne(`${api_service}/classrooms/1/students`)
      .flush('erro', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(component.modalAberto()).toBeTrue();
    expect(component.modalMensagem()).toBe('Erro ao carregar alunos da turma');
    expect(component.modalClass()).toContain('show');
  });

  it('deve abrir modal de erro quando atualizar turmas falha', () => {
    fixture.detectChanges();

    component.atualizarTurmas();
    httpMock
      .expectOne(`${api_service}/classrooms/my/teacher`)
      .flush('erro', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(component.modalAberto()).toBeTrue();
    expect(component.modalMensagem()).toBe('Não foi possível atualizar as turmas.');
    component.fecharModal();
  });

  it('deve atualizar os alunos do responsável e abrir modal em erro', () => {
    fixture.detectChanges();

    authService.login('a@b.com', 'senha').subscribe();
    const loginReq = httpMock.expectOne(`${api_service}/auth/login`);
    loginReq.flush({ token: 'jwt', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/students/my/responsible`).flush([]);

    component.atualizarAlunos();
    httpMock
      .expectOne(`${api_service}/students/my/responsible`)
      .flush('erro', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(component.modalAberto()).toBeTrue();
    expect(component.modalMensagem()).toBe('Não foi possível atualizar os alunos.');
    component.fecharModal();
  });

  it('deve atualizar os alunos da turma selecionada quando professor', () => {
    fixture.detectChanges();

    component.turmaSelecionada.set({ id: 4, name: 'Turma D' });
    component.atualizarAlunos();

    const req = httpMock.expectOne(`${api_service}/classrooms/4/students`);
    expect(req.request.method).toBe('GET');
    req.flush({ students: [] });
  });

  it('não deve chamar a API ao atualizar alunos sem turma selecionada (professor)', () => {
    fixture.detectChanges();

    component.turmaSelecionada.set(null);
    component.atualizarAlunos();

    expect(component.modalAberto()).toBeFalse();
  });

  it('deve abrir modal de sucesso e fechar ao salvar anotação', () => {
    fixture.detectChanges();

    authService.login('a@b.com', 'senha').subscribe();
    httpMock.expectOne(`${api_service}/auth/login`).flush({ token: 'jwt', role: roleEnum.TEACHER });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/classrooms/my/teacher`).flush({ teacherId: 1, teacherName: 'Prof', classrooms: [] });
    fixture.detectChanges();

    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });
    component.salvarAnotacao({ texto: 'Nota', privado: false, imagem: null });

    const req = httpMock.expectOne(`${api_service}/notes`);
    expect(req.request.method).toBe('POST');
    req.flush(null);
    fixture.detectChanges();

    expect(component.modalAberto()).toBeTrue();
    expect(component.modalMensagem()).toBe('Anotação salva com sucesso');

    component.fecharModal();

    expect(component.modalAberto()).toBeFalse();
    expect(component.modalClass()).toBe('modal fade');
  });

  it('deve abrir modal de erro quando salvar anotação falha', () => {
    fixture.detectChanges();

    authService.login('a@b.com', 'senha').subscribe();
    httpMock.expectOne(`${api_service}/auth/login`).flush({ token: 'jwt', role: roleEnum.TEACHER });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/classrooms/my/teacher`).flush({ teacherId: 1, teacherName: 'Prof', classrooms: [] });
    fixture.detectChanges();

    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });
    component.salvarAnotacao({ texto: 'Nota', privado: false, imagem: null });

    httpMock
      .expectOne(`${api_service}/notes`)
      .flush('erro', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(component.modalAberto()).toBeTrue();
    expect(component.modalMensagem()).toBe('Erro ao salvar anotação');
    component.fecharModal();
  });

  it('não deve salvar nada quando o papel não está definido', () => {
    fixture.detectChanges();

    // Sem login: aluno selecionado mas sem papel não deve salvar.
    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });
    component.salvarAnotacao({ texto: 'Nota', privado: false, imagem: null });
    httpMock.expectNone(`${api_service}/notes`);
  });
});
