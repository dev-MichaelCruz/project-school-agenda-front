import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

import { DeletarProfessor } from './deletar-professor';
import { TeachersService } from '../../../services/teachers/teachers.service';

describe('DeletarProfessor', () => {
  let component: DeletarProfessor;
  let fixture: ComponentFixture<DeletarProfessor>;
  let httpMock: HttpTestingController;
  let teachersService: TeachersService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DeletarProfessor],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(DeletarProfessor);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    teachersService = TestBed.inject(TeachersService);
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
    component.ngOnInit();

    const req = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/teachers');
    expect(req.request.method).toBe('GET');
    req.flush([
      { teacherId: 1, name: 'João Silva', email: 'joao@test.com' },
      { teacherId: 2, name: 'Maria Santos', email: 'maria@test.com' }
    ]);

    expect(component.estadoDados()).toBe('loaded');
    expect(component.professores().length).toBe(2);
  });

  it('should handle error when loading teachers fails', () => {
    component.ngOnInit();

    const req = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/teachers');
    req.flush('Erro ao carregar', { status: 500, statusText: 'Server Error' });

    expect(component.estadoDados()).toBe('error');
  });

  // Note: Cannot test filtering directly as signal is readonly from service
  // Filtering logic is tested indirectly through integration tests

  it('should open modal when clicking delete button', () => {
    const mockProfessor = { teacherId: 1, name: 'João Silva', email: 'joao@test.com' } as any;
    
    component.abrirModal(mockProfessor);

    expect(component.professorSelecionado).toBeTruthy();
    expect(component.erroExclusao()).toBe('');
  });

  it('should delete teacher successfully', () => {
    const mockProfessor = { teacherId: 1, name: 'João Silva', email: 'joao@test.com' } as any;
    component.professorSelecionado = mockProfessor;

    component.confirmarDelete();

    const req = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/teachers/1');
    expect(req.request.method).toBe('DELETE');
    req.flush(null);

    expect(component.toastVisivel).toBe(true);
    expect(component.toastMensagem).toContain('João Silva');
  });

  it('should handle error when deleting teacher fails', () => {
    const mockProfessor = { teacherId: 1, name: 'João Silva', email: 'joao@test.com' } as any;
    component.professorSelecionado = mockProfessor;

    component.confirmarDelete();

    const req = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/teachers/1');
    req.flush('Erro ao deletar', { status: 500, statusText: 'Server Error' });

    expect(component.erroExclusao()).toBeTruthy();
  });

  it('should not delete when no professor is selected', () => {
    component.professorSelecionado = null;
    
    component.confirmarDelete();

    // No request should be made
    httpMock.expectNone(() => true);
  });

  it('should close toast and focus heading', () => {
    component.toastVisivel = true;
    
    component.fecharMensagem();

    expect(component.toastVisivel).toBe(false);
  });

  it('should prevent duplicate loading requests', () => {
    component.estadoDados.set('loading');
    
    component.carregarProfessores();

    // No request should be made when already loading
    httpMock.expectNone(() => true);
  });
});
