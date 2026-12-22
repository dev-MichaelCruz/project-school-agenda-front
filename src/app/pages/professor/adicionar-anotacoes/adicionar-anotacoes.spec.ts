import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { AdicionarAnotacoes } from './adicionar-anotacoes';
import { AuthService } from '../../../services/auth-service';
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
  });

  it('should create', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  it('deve iniciar na etapa de seleÃ§Ã£o de turma', () => {
    fixture.detectChanges();
    expect(component.etapa()).toBe('turma');
    expect(component.turmaSelecionada()).toBeNull();
    expect(component.alunoSelecionado()).toBeNull();
  });

  it('deve carregar as turmas quando o papel Ã© professor', () => {
    authService.login('a@b.com', 'senha').subscribe({ error: () => {} });

    const req = httpMock.expectOne(`${api_service}/auth/login`);
    req.flush({ token: 'jwt', role: roleEnum.TEACHER });
    fixture.detectChanges();

    const turmasReq = httpMock.expectOne(`${api_service}/classrooms/my/teacher`);
    expect(turmasReq.request.method).toBe('GET');
    turmasReq.flush({ teacherId: 1, teacherName: 'Prof', classrooms: [{ id: 1, name: 'Turma A' }] });
    fixture.detectChanges();

    expect(component.turmas().length).toBe(1);
  });

  it('deve pular a seleÃ§Ã£o de turma quando o papel Ã© responsÃ¡vel', () => {
    authService.login('a@b.com', 'senha').subscribe({ error: () => {} });

    const req = httpMock.expectOne(`${api_service}/auth/login`);
    req.flush({ token: 'jwt', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();

    // ResponsÃ¡vel nÃ£o escolhe turma: vai direto para os prÃ³prios alunos.
    expect(component.etapa()).toBe('aluno');

    const alunosReq = httpMock.expectOne(`${api_service}/students/my/responsible`);
    expect(alunosReq.request.method).toBe('GET');
    alunosReq.flush([]);
  });

  it('deve avanÃ§ar para a etapa de aluno ao selecionar uma turma', () => {
    fixture.detectChanges();

    component.selecionarTurma({ id: 1, name: 'Turma A' });
    fixture.detectChanges();

    const req = httpMock.expectOne(`${api_service}/classrooms/1`);
    expect(req.request.method).toBe('GET');
    req.flush({ teacherId: 1, teacherName: 'Prof', classrooms: [] });
    fixture.detectChanges();

    expect(component.turmaSelecionada()).toEqual({ id: 1, name: 'Turma A' });
    expect(component.etapa()).toBe('aluno');
  });

  it('deve voltar para a etapa de turma quando o papel Ã© professor', () => {
    fixture.detectChanges();

    component.selecionarTurma({ id: 1, name: 'Turma A' });

    const req = httpMock.expectOne(`${api_service}/classrooms/1`);
    req.flush({ teacherId: 1, teacherName: 'Prof', classrooms: [] });

    component.voltarTurma();
    expect(component.etapa()).toBe('turma');
  });

  it('nÃ£o deve permitir voltar para a etapa de turma quando o papel Ã© responsÃ¡vel', () => {
    fixture.detectChanges();

    authService.login('a@b.com', 'senha').subscribe({ error: () => {} });

    const req = httpMock.expectOne(`${api_service}/auth/login`);
    req.flush({ token: 'jwt', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();

    component.voltarTurma();
    expect(component.etapa()).toBe('aluno');

    httpMock.expectOne(`${api_service}/students/my/responsible`).flush([]);
  });

  it('deve avanÃ§ar para a etapa do formulÃ¡rio ao selecionar um aluno', () => {
    fixture.detectChanges();

    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });
    fixture.detectChanges();

    expect(component.alunoSelecionado()).toEqual({ id: 7, name: 'Aluno', gender: 'M' });
    expect(component.etapa()).toBe('form');
  });

  it('deve salvar uma anotaÃ§Ã£o nÃ£o privada quando o papel Ã© professor', () => {
    fixture.detectChanges();

    authService.login('a@b.com', 'senha').subscribe({ error: () => {} });

    const loginReq = httpMock.expectOne(`${api_service}/auth/login`);
    loginReq.flush({ token: 'jwt', role: roleEnum.TEACHER });

    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });

    component.salvarAnotacao({ texto: 'Ã“timo desempenho', privado: false, imagem: null });

    const req = httpMock.expectOne(`${api_service}/notes`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body.get('studentId')).toBe('7');
    expect(req.request.body.get('content')).toBe('Ã“timo desempenho');
    expect(req.request.body.get('visibleToResponsible')).toBe('true');
    req.flush(null);
  });

  it('deve forÃ§ar visibilidade para o responsÃ¡vel ao salvar com papel de responsÃ¡vel', () => {
    fixture.detectChanges();

    authService.login('a@b.com', 'senha').subscribe({ error: () => {} });

    const loginReq = httpMock.expectOne(`${api_service}/auth/login`);
    loginReq.flush({ token: 'jwt', role: roleEnum.RESPONSIBLE });

    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });

    // ResponsÃ¡vel tenta marcar como privado: deve virar pÃºblico para o professor.
    component.salvarAnotacao({ texto: 'Nota', privado: true, imagem: null });

    const req = httpMock.expectOne(`${api_service}/notes`);
    expect(req.request.body.get('visibleToResponsible')).toBe('true');
    req.flush(null);
  });

  it('nÃ£o deve salvar nada quando nÃ£o hÃ¡ aluno selecionado', () => {
    fixture.detectChanges();
    component.salvarAnotacao({ texto: 'Nota', privado: false, imagem: null });
    httpMock.expectNone(`${api_service}/notes`);
  });
});
