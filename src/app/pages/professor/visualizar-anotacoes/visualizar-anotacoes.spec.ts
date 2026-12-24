import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

import { VisualizarAnotacoesComponent } from './visualizar-anotacoes';
import { AuthService } from '../../../services/auth.service';
import { roleEnum } from '../../../types/role';
import { api_service } from '../../../services/base-url';
import { NoteDTO } from '../../../models/notes.dto';
import { saveSession } from '../../../services/session-storage';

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
});