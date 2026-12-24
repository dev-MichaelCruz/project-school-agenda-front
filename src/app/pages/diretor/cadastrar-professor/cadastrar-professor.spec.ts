import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

import { CadastrarProfessor } from './cadastrar-professor';
import { api_service } from '../../../services/base-url';

describe('CadastrarProfessor', () => {
  let component: CadastrarProfessor;
  let fixture: ComponentFixture<CadastrarProfessor>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CadastrarProfessor],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(CadastrarProfessor);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should initialize form with empty values', () => {
    expect(component.form.get('name')?.value).toBe('');
    expect(component.form.get('lastName')?.value).toBe('');
    expect(component.form.get('email')?.value).toBe('');
    expect(component.form.get('password')?.value).toBe('');
    expect(component.classrooms.length).toBe(1);
  });

  it('should load classrooms on init', () => {
    fixture.detectChanges();

    const req = httpMock.expectOne(`${api_service}/director/classrooms`);
    expect(req.request.method).toBe('GET');
    req.flush([
      { id: 1, name: 'Turma A' },
      { id: 2, name: 'Turma B' }
    ]);

    expect(component.availableClassrooms().length).toBe(2);
  });

  it('should add classroom to form array', () => {
    const initialLength = component.classrooms.length;

    component.addClassroom();

    expect(component.classrooms.length).toBe(initialLength + 1);
    expect(component.classrooms.at(initialLength).value).toBeNull();
  });

  it('should remove classroom from form array', () => {
    component.addClassroom();
    const lengthAfterAdd = component.classrooms.length;

    component.removeClassroom(0);

    expect(component.classrooms.length).toBe(lengthAfterAdd - 1);
  });

  it('should not remove last classroom', () => {
    const initialLength = component.classrooms.length;

    component.removeClassroom(0);

    expect(component.classrooms.length).toBe(initialLength);
  });

  it('should validate form as invalid when empty', () => {
    component.form.markAllAsTouched();

    expect(component.form.invalid).toBe(true);
  });

  it('should register professor successfully', () => {
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/director/classrooms`).flush([{ id: 1, name: 'Turma A' }]);

    component.form.patchValue({
      name: 'João',
      lastName: 'Silva',
      email: 'joao@test.com',
      password: '123456'
    });

    component.classrooms.at(0).setValue(1);

    component.register();

    const req = httpMock.expectOne(`${api_service}/director/teachers`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body.classroomIds).toEqual([1]);
    req.flush({ name: 'Prof. João' });

    expect(component.salvando()).toBeFalse();
  });

  it('should handle error when registering professor fails', () => {
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/director/classrooms`).flush([{ id: 1, name: 'Turma A' }]);

    component.form.patchValue({
      name: 'João',
      lastName: 'Silva',
      email: 'joao@test.com',
      password: '123456'
    });

    component.classrooms.at(0).setValue(1);

    component.register();

    const req = httpMock.expectOne(`${api_service}/director/teachers`);
    req.flush('Erro ao cadastrar', { status: 500, statusText: 'Server Error' });

    expect(component.salvando()).toBeFalse();
  });

  it('should not register when form is invalid', () => {
    component.form.markAllAsTouched();

    component.register();

    // O guard impede a requisição e o estado de envio nunca liga.
    httpMock.expectNone(() => true);
    expect(component.salvando()).toBeFalse();
  });

  it('should reset form after successful registration', () => {
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/director/classrooms`).flush([{ id: 1, name: 'Turma A' }]);

    component.form.patchValue({
      name: 'João',
      lastName: 'Silva',
      email: 'joao@test.com',
      password: '123456'
    });

    component.classrooms.at(0).setValue(1);

    component.register();

    const req = httpMock.expectOne(`${api_service}/director/teachers`);
    req.flush({ name: 'Prof. João' });

    expect(component.form.get('name')?.value).toBe('');
    expect(component.classrooms.length).toBe(1);
    expect(component.classrooms.at(0).value).toBeNull();
  });

  it('deve permitir nova tentativa bem-sucedida após HTTP 500 no carregamento de turmas', () => {
    fixture.detectChanges();

    // Primeira tentativa falha com 500 → estado de erro visível.
    httpMock
      .expectOne(`${api_service}/director/classrooms`)
      .flush('Erro', { status: 500, statusText: 'Server Error' });
    expect(component.estadoTurmas()).toBe('error');

    // Retry: carregarTurmas() é um método dedicado (não o ngOnInit),
    // exatamente como o botão de recarga do template invokes.
    component.carregarTurmas();
    expect(component.estadoTurmas()).toBe('loading');

    httpMock
      .expectOne(`${api_service}/director/classrooms`)
      .flush([{ id: 1, name: 'Turma A' }]);

    expect(component.estadoTurmas()).toBe('loaded');
    expect(component.availableClassrooms().length).toBe(1);
    expect(component.availableClassrooms()[0].name).toBe('Turma A');
  });

  it('deve bloquear submit duplicado enquanto o cadastro está pendente', () => {
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/director/classrooms`).flush([{ id: 1, name: 'Turma A' }]);

    component.form.patchValue({
      name: 'João',
      lastName: 'Silva',
      email: 'joao@test.com',
      password: '123456'
    });
    component.classrooms.at(0).setValue(1);

    component.register();
    expect(component.salvando()).toBeTrue();
    const req = httpMock.expectOne(`${api_service}/director/teachers`);

    // Segundo submit com a requisição pendente não dispara outra POST:
    // a primeira requisição já foi consumida pelo expectOne acima, então
    // não deve haver nenhuma requisição adicional aberta.
    component.register();
    httpMock.expectNone(() => true);

    req.flush({ name: 'Prof. João' });
    expect(component.salvando()).toBeFalse();
  });
});