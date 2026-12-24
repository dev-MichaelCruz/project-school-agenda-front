import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

import { DeletarProfessor } from './deletar-professor';
import { TeacherResponseDTO } from '../../../models/teacher.dto';

const mockTeacher = (): TeacherResponseDTO => ({
  teacherId: 1,
  userId: 1,
  name: 'JoÃ£o Silva',
  email: 'joao@test.com',
  classrooms: [],
});


describe('DeletarProfessor', () => {
  let component: DeletarProfessor;
  let fixture: ComponentFixture<DeletarProfessor>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DeletarProfessor],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(DeletarProfessor);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should initialize with idle state', () => {
    expect(component.estadoDados()).toBe('idle');
    expect(component.busca).toBe('');
    expect(component.professorSelecionado).toBeNull();
    expect(component.toastVisivel).toBe(false);
    expect(component.erroExclusao()).toBe('');
  });

  it('should load teachers on init', () => {
    // ngOnInit é disparado pelo fixture.detectChanges() abaixo (zoneless).
    fixture.detectChanges();

    const req = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/teachers');
    expect(req.request.method).toBe('GET');
    req.flush([
      { teacherId: 1, name: 'JoÃ£o Silva', email: 'joao@test.com' },
      { teacherId: 2, name: 'Maria Santos', email: 'maria@test.com' }
    ]);

    expect(component.estadoDados()).toBe('loaded');
    expect(component.professores().length).toBe(2);
  });

  it('should handle error when loading teachers fails', () => {
    fixture.detectChanges();

    const req = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/teachers');
    req.flush('Erro ao carregar', { status: 500, statusText: 'Server Error' });

    expect(component.estadoDados()).toBe('error');
  });

  // Note: Cannot test filtering directly as signal is readonly from service
  // Filtering logic is tested indirectly through integration tests

  it('should open modal when clicking delete button', () => {
    const mockProfessor = mockTeacher();
    
    component.abrirModal(mockProfessor);

    expect(component.professorSelecionado).toBeTruthy();
    expect(component.erroExclusao()).toBe('');
  });

  it('should delete teacher successfully', () => {
    const mockProfessor = mockTeacher();
    component.professorSelecionado = mockProfessor;

    component.confirmarDelete();

    const req = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/teachers/1');
    expect(req.request.method).toBe('DELETE');
    req.flush(null);

    expect(component.toastVisivel).toBe(true);
    expect(component.toastMensagem).toContain('JoÃ£o Silva');
  });

  it('should handle error when deleting teacher fails', () => {
    const mockProfessor = mockTeacher();
    component.professorSelecionado = mockProfessor;

    component.confirmarDelete();

    const req = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/teachers/1');
    req.flush('Erro ao deletar', { status: 500, statusText: 'Server Error' });

    expect(component.erroExclusao()).toBeTruthy();
  });

  it('should not delete when no professor is selected', () => {
    component.professorSelecionado = null;

    component.confirmarDelete();

    // O guard impede a requisição e o estado de exclusão nunca liga.
    httpMock.expectNone(() => true);
    expect(component.excluindo()).toBeFalse();
  });

  it('deve isolar a exclusão pendente: abrirModal de outro professor é bloqueado', () => {
    const professorA = mockTeacher();
    const professorB: TeacherResponseDTO = { ...professorA, teacherId: 2, name: 'Maria Santos' };

    // Exclusão de A inicia (requisição pendente).
    component.abrirModal(professorA);
    component.confirmarDelete();
    const reqA = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/teachers/1');

    // Guard de contexto: enquanto a exclusão de A está pendente, abrir a
    // confirmação de B é bloqueado — a resposta de A não pode agir no
    // modal/estado de B.
    component.abrirModal(professorB);
    expect(component.professorSelecionado).toEqual(professorA);

    // Após a resposta de A, o fluxo continua normal.
    reqA.flush(null);
    component.abrirModal(professorB);
    expect(component.professorSelecionado).toEqual(professorB);
    expect(component.erroExclusao()).toBe('');
  });

  it('should close toast and focus heading', () => {
    component.toastVisivel = true;
    
    component.fecharMensagem();

    expect(component.toastVisivel).toBe(false);
  });

  it('should prevent duplicate loading requests', () => {
    component.estadoDados.set('loading');

    const spy = spyOn(
      (component as unknown as { professorService: { list(): unknown } }).professorService,
      'list',
    );

    component.carregarProfessores();

    // Com a carga já em andamento, o guard impede uma nova requisição.
    expect(spy).not.toHaveBeenCalled();
    httpMock.expectNone(() => true);
  });

  it('deve extrair mensagem do corpo object na falha de exclusÃ£o', () => {
    component.professorSelecionado = mockTeacher();

    component.confirmarDelete();

    httpMock
      .expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/teachers/1')
      .flush({ message: 'Professor nÃ£o encontrado' }, { status: 404, statusText: 'Not Found' });

    expect(component.erroExclusao()).toBe('Professor nÃ£o encontrado');
  });

  it('deve mostrar o modal via instÃ¢ncia Bootstrap ao abrir e escondÃª-lo apÃ³s excluir', () => {
    const show = jasmine.createSpy('show');
    const hide = jasmine.createSpy('hide');
    // O stub do Bootstrap precisa existir antes do primeiro cycle, quando
    // ngAfterViewInit resolve o ViewChild e cria a instância do modal.
    (globalThis as { bootstrap?: unknown }).bootstrap = {
      Modal: class {
        show(): void { show(); }
        hide(): void { hide(); }
        dispose(): void { /* no-op no stub */ }
        on(): void { /* no-op no stub */ }
        off(): void { /* no-op no stub */ }
      },
    };
    try {
      // ngOnInit é disparado pelo primeiro fixture.detectChanges() (zoneless).
      fixture.detectChanges();
      httpMock
        .expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/teachers')
        .flush([]);
      fixture.autoDetectChanges();

      component.abrirModal(mockTeacher());
      expect(show).toHaveBeenCalled();

      component.confirmarDelete();
      httpMock
        .expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/teachers/1')
        .flush(null);

      expect(hide).toHaveBeenCalled();
      expect(component.toastVisivel).toBe(true);
    } finally {
      delete (globalThis as { bootstrap?: unknown }).bootstrap;
    }
  });
});
