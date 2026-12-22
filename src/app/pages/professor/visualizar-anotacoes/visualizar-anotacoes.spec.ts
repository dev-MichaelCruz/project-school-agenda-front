import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { VisualizarAnotacoesComponent } from './visualizar-anotacoes';
import { AuthService } from '../../../services/auth-service';
import { roleEnum } from '../../../types/role';
import { api_service } from '../../../services/base-url';

/** Faz login para definir o papel (e dispara os efeitos do componente). */
function loginAs(authService: AuthService, role: string): void {
  authService.login('a@b.com', 'senha').subscribe({ error: () => {} });
}

function noteDto(id: number, authorRole: string) {
  return {
    id,
    studentId: 7,
    studentName: 'Aluno',
    authorId: id,
    authorName: 'Autor',
    authorRole,
    title: 'AnotaÃ§Ã£o',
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

  it('deve iniciar na etapa de seleÃ§Ã£o de turma', () => {
    fixture.detectChanges();
    expect(component.etapa()).toBe('turma');
    expect(component.anotacaoSelecionada()).toBeNull();
  });

  it('deve carregar as turmas quando o papel Ã© professor', () => {
    fixture.detectChanges();
    loginAs(authService, roleEnum.TEACHER);

    httpMock.expectOne(`${api_service}/auth/login`).flush({ token: 'jwt', role: roleEnum.TEACHER });
    fixture.detectChanges();

    const req = httpMock.expectOne(`${api_service}/classrooms/my/teacher`);
    expect(req.request.method).toBe('GET');
    req.flush({ teacherId: 1, teacherName: 'Prof', classrooms: [{ id: 1, name: 'Turma A' }] });
    fixture.detectChanges();

    expect(component.turmas().length).toBe(1);
  });

  it('deve pular a seleÃ§Ã£o de turma quando o papel Ã© responsÃ¡vel', () => {
    fixture.detectChanges();
    loginAs(authService, roleEnum.RESPONSIBLE);

    httpMock.expectOne(`${api_service}/auth/login`).flush({ token: 'jwt', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();

    expect(component.etapa()).toBe('aluno');

    const req = httpMock.expectOne(`${api_service}/students/my/responsible`);
    req.flush([]);
  });

  it('deve carregar e classificar as anotaÃ§Ãµes do aluno selecionado', () => {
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

  it('deve filtrar as anotaÃ§Ãµes pela busca', () => {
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

  it('deve exibir a anotaÃ§Ã£o selecionada', () => {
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

  it('nÃ£o deve permitir marcar como lida a prÃ³pria anotaÃ§Ã£o', () => {
    fixture.detectChanges();

    component.selecionarAluno({ id: 7, name: 'Aluno', gender: 'M' });
    fixture.detectChanges();

    httpMock
      .expectOne(`${api_service}/notes/student/7`)
      .flush([noteDto(1, roleEnum.TEACHER)]);
    fixture.detectChanges();

    // Sem papel logado (ou anotaÃ§Ã£o do mesmo autor), nÃ£o pode marcar.
    component.selecionar(1);
    expect(component.podeMarcarComoLida()).toBe(false);
  });

  it('nÃ£o deve chamar a API ao marcar como lida sem anotaÃ§Ã£o selecionada', () => {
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

  it('deve voltar para a etapa de aluno e limpar a seleÃ§Ã£o', () => {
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
});
