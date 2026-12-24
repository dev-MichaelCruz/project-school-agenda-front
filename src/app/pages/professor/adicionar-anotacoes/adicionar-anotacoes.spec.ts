import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

import { AdicionarAnotacoes } from './adicionar-anotacoes';
import { AuthService } from '../../../services/auth.service';
import { roleEnum } from '../../../types/role';
import { api_service } from '../../../services/base-url';
import { saveSession } from '../../../services/session-storage';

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

  it('deve ignorar resposta obsoleta de alunos quando o usuário volta para turmas', () => {
    component.selecionarTurma({ id: 3, name: 'Turma C' });

    // Requisição ainda pendente — usuário volta para a lista de turmas.
    component.voltarTurma();
    expect(component.etapa()).toBe('turma');

    // Resposta tardia chega após o voltar. O guard de geração (que foi
    // incrementado em voltarTurma) descarta a resposta: a etapa NÃO avança
    // e o estado dos alunos não é aplicado com dados de seleção antiga.
    httpMock.expectOne(`${api_service}/classrooms/3/students`)
      .flush({ students: [{ id: 8, name: 'Aluno C' }] });
    fixture.detectChanges();

    expect(component.etapa()).toBe('turma');

    // Novo fluxo completo a partir de uma seleção válida.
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
});