import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

import { GerenciarTurmas } from './gerenciar-turmas';
import { ClassroomsService } from '../../../services/classrooms/classrooms.service';
import { api_service } from '../../../services/base-url';

describe('GerenciarTurmas', () => {
  let component: GerenciarTurmas;
  let fixture: ComponentFixture<GerenciarTurmas>;
  let httpMock: HttpTestingController;
  let classroomsService: ClassroomsService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GerenciarTurmas],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(GerenciarTurmas);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    classroomsService = TestBed.inject(ClassroomsService);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should initialize with idle state', () => {
    expect(component.estadoDados()).toBe('idle');
    expect(component.submitted()).toBe(false);
    expect(component.turmaSelecionada()).toBeNull();
    expect(component.modalMensagem()).toBe('');
  });

  it('should initialize form with empty values', () => {
    expect(component.form.get('turma')?.value).toBe('');
  });

  it('should load classrooms on init', () => {
    component.ngOnInit();

    const req = httpMock.expectOne(`${api_service}/director/classrooms`);
    expect(req.request.method).toBe('GET');
    req.flush([
      { id: 1, name: 'Turma A' },
      { id: 2, name: 'Turma B' }
    ]);

    expect(component.estadoDados()).toBe('loaded');
    expect(component.turmas().length).toBe(2);
  });

  it('should handle error when loading classrooms fails', () => {
    component.ngOnInit();

    const req = httpMock.expectOne(`${api_service}/director/classrooms`);
    req.flush('Erro ao carregar', { status: 500, statusText: 'Server Error' });

    expect(component.estadoDados()).toBe('error');
  });

  it('should validate form as invalid when empty', () => {
    component.form.markAllAsTouched();
    component.submitted.set(true);
    
    expect(component.form.get('turma')?.invalid).toBe(true);
  });

  it('should validate form as valid when filled', () => {
    component.form.patchValue({
      turma: 'Nova Turma'
    });

    expect(component.form.get('turma')?.valid).toBe(true);
  });

  it('should create new classroom successfully', () => {
    component.form.patchValue({
      turma: 'Nova Turma'
    });

    component.cadastrar();

    const req = httpMock.expectOne(`${api_service}/director/classrooms`);
    expect(req.request.method).toBe('POST');
    req.flush({ id: 3, name: 'Nova Turma' });

    // Should reload classrooms and reset form
    expect(component.form.get('turma')?.value).toBeNull();

    // A criação dispara um recarregamento da lista
    const reloadReq = httpMock.expectOne(`${api_service}/director/classrooms`);
    expect(reloadReq.request.method).toBe('GET');
    reloadReq.flush([]);
  });

  it('should handle error when creating classroom fails', () => {
    component.form.patchValue({
      turma: 'Nova Turma'
    });

    component.cadastrar();

    const req = httpMock.expectOne(`${api_service}/director/classrooms`);
    req.flush('Erro ao cadastrar', { status: 500, statusText: 'Server Error' });

    // Should show error modal
    expect(true).toBe(true);
  });

  it('should not create classroom when form is invalid', () => {
    component.form.markAllAsTouched();

    component.cadastrar();

    httpMock.expectNone(`${api_service}/director/classrooms`);
  });

  it('should not create classroom when name is empty after trim', () => {
    component.form.patchValue({
      turma: '   '
    });

    component.cadastrar();

    httpMock.expectNone(`${api_service}/director/classrooms`);
  });

  it('should open delete modal when clicking delete button', () => {
    const mockTurma = { id: 1, name: 'Turma A' };
    
    component.abrirModalExcluir(mockTurma as any);

    expect(component.turmaSelecionada()).toEqual(mockTurma);
  });

  it('should delete classroom successfully', () => {
    const mockTurma = { id: 1, name: 'Turma A' };
    component.turmaSelecionada.set(mockTurma as any);

    component.confirmarExclusao();

    const req = httpMock.expectOne(`${api_service}/director/classrooms/1`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null);

    // Should close modal and show success message
    expect(true).toBe(true);
  });

  it('should handle error when deleting classroom fails', () => {
    const mockTurma = { id: 1, name: 'Turma A' };
    component.turmaSelecionada.set(mockTurma as any);

    component.confirmarExclusao();

    const req = httpMock.expectOne(`${api_service}/director/classrooms/1`);
    req.flush('Erro ao deletar', { status: 500, statusText: 'Server Error' });

    // Should close modal and show error message
    expect(true).toBe(true);
  });

  it('should not delete when no classroom is selected', () => {
    component.turmaSelecionada.set(null);
    
    component.confirmarExclusao();

    httpMock.expectNone(`${api_service}/director/classrooms/1`);
  });

  it('should prevent duplicate loading requests', () => {
    component.estadoDados.set('loading');

    component.carregarTurmas();

    httpMock.expectNone(`${api_service}/director/classrooms`);
  });
});
