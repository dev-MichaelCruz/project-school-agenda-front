import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

import { GerenciarTurmas } from './gerenciar-turmas';
import { api_service } from '../../../services/base-url';

describe('GerenciarTurmas', () => {
  let component: GerenciarTurmas;
  let fixture: ComponentFixture<GerenciarTurmas>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GerenciarTurmas],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(GerenciarTurmas);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should load turmas on init', () => {
    fixture.detectChanges();

    const req = httpMock.expectOne(`${api_service}/director/classrooms`);
    expect(req.request.method).toBe('GET');
    req.flush([
      { id: 1, name: 'Turma A' },
      { id: 2, name: 'Turma B' }
    ]);

    expect(component.turmas().length).toBe(2);
    expect(component.estadoDados()).toBe('loaded');
  });

  it('should set error state when loading turmas fails', () => {
    fixture.detectChanges();

    const req = httpMock.expectOne(`${api_service}/director/classrooms`);
    req.flush('Erro ao carregar', { status: 500, statusText: 'Server Error' });

    expect(component.estadoDados()).toBe('error');
  });

  it('should validate form as invalid when empty', () => {
    component.form.markAllAsTouched();

    expect(component.form.invalid).toBe(true);
  });

  it('should not cadastrar when form is invalid', () => {
    component.form.markAllAsTouched();

    component.cadastrar();

    // O guard impede a requisição e o estado de envio nunca liga.
    httpMock.expectNone(() => true);
    expect(component.salvando()).toBeFalse();
  });

  it('should cadastrar turma successfully', () => {
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/director/classrooms`).flush([]);

    component.form.patchValue({ turma: 'Turma C' });

    component.cadastrar();

    const req = httpMock.expectOne(`${api_service}/director/classrooms`);
    expect(req.request.method).toBe('POST');
    req.flush({ id: 3, name: 'Turma C' });

    // Recarrega a lista após o cadastro.
    httpMock.expectOne(`${api_service}/director/classrooms`).flush([]);

    expect(component.salvando()).toBeFalse();
    expect(component.form.controls.turma.value).toBe('');
  });

  it('should handle error when cadastrar fails', () => {
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/director/classrooms`).flush([]);

    component.form.patchValue({ turma: 'Turma C' });

    component.cadastrar();

    const req = httpMock.expectOne(`${api_service}/director/classrooms`);
    req.flush('Erro ao cadastrar', { status: 500, statusText: 'Server Error' });

    expect(component.salvando()).toBeFalse();
  });

  it('should open confirm modal when deleting', () => {
    const turma = { id: 1, name: 'Turma A' };

    const openSpy = spyOn(component.confirmModal!, 'open');

    component.abrirModalExcluir(turma);

    expect(component.turmaSelecionada()).toBe(turma);
    expect(openSpy).toHaveBeenCalled();
  });

  it('should delete turma on confirm', () => {
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/director/classrooms`).flush([]);

    component.turmaSelecionada.set({ id: 1, name: 'Turma A' });

    component.confirmarExclusao();

    const req = httpMock.expectOne(`${api_service}/director/classrooms/1`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null);

    expect(component.excluindo()).toBeFalse();
  });

  it('should show error in confirm modal when delete fails', () => {
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/director/classrooms`).flush([]);

    component.turmaSelecionada.set({ id: 1, name: 'Turma A' });

    component.confirmarExclusao();

    const req = httpMock.expectOne(`${api_service}/director/classrooms/1`);
    req.flush('Erro ao deletar', { status: 500, statusText: 'Server Error' });

    expect(component.excluindo()).toBeFalse();
    expect(component.erroExclusao()).toContain('Erro ao deletar');
  });

  it('should not delete when no turma is selected', () => {
    component.confirmarExclusao();

    // O guard impede a requisição e o estado de exclusão nunca liga.
    httpMock.expectNone(() => true);
    expect(component.excluindo()).toBeFalse();
  });
});