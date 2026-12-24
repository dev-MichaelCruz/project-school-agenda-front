import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

import { CadastrarFamilia } from './cadastrar-familia';
import { api_service } from '../../../services/base-url';

describe('CadastrarFamilia', () => {
  let component: CadastrarFamilia;
  let fixture: ComponentFixture<CadastrarFamilia>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CadastrarFamilia],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(CadastrarFamilia);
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
    expect(component.children.length).toBe(1);
  });

  it('should load classrooms on init', () => {
    fixture.detectChanges();

    const req = httpMock.expectOne(`${api_service}/director/classrooms`);
    expect(req.request.method).toBe('GET');
    req.flush([
      { id: 1, name: 'Turma A' },
      { id: 2, name: 'Turma B' }
    ]);

    expect(component.classrooms().length).toBe(2);
  });

  it('should handle error when loading classrooms fails', () => {
    fixture.detectChanges();

    const req = httpMock.expectOne(`${api_service}/director/classrooms`);
    req.flush('Erro ao carregar', { status: 500, statusText: 'Server Error' });

    expect(component.classrooms()).toEqual([]);
  });

  it('should add child to form array', () => {
    const initialLength = component.children.length;

    component.addChild();

    expect(component.children.length).toBe(initialLength + 1);
  });

  it('should remove child from form array', () => {
    component.addChild();
    const lengthAfterAdd = component.children.length;

    component.removeChild(0);

    expect(component.children.length).toBe(lengthAfterAdd - 1);
  });

  it('should not remove last child', () => {
    const initialLength = component.children.length;

    component.removeChild(0);

    expect(component.children.length).toBe(initialLength);
  });

  it('should validate form as invalid when empty', () => {
    component.form.markAllAsTouched();

    expect(component.form.invalid).toBe(true);
  });

  it('should validate form as valid when all required fields are filled', () => {
    component.form.patchValue({
      name: 'João',
      lastName: 'Silva',
      email: 'joao@test.com',
      password: '123456'
    });

    component.children.at(0).patchValue({
      name: 'Maria',
      gender: 'F',
      birthDate: '2020-01-01',
      classroomId: 1
    });

    expect(component.form.get('name')?.valid).toBe(true);
    expect(component.form.get('email')?.valid).toBe(true);
  });

  it('should register family successfully', () => {
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/director/classrooms`).flush([{ id: 1, name: 'Turma A' }]);

    component.form.patchValue({
      name: 'João',
      lastName: 'Silva',
      email: 'joao@test.com',
      password: '123456'
    });

    component.children.at(0).patchValue({
      name: 'Maria',
      gender: 'F',
      birthDate: '2020-01-01',
      classroomId: 1
    });

    component.register();

    const req = httpMock.expectOne(`${api_service}/director/families`);
    expect(req.request.method).toBe('POST');
    req.flush({ name: 'Família Silva' });

    expect(component.salvando()).toBeFalse();
  });

  it('should send numeric classroomId in the payload (no string coercion)', () => {
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/director/classrooms`).flush([{ id: 7, name: 'Turma G' }]);

    component.form.patchValue({
      name: 'João',
      lastName: 'Silva',
      email: 'joao@test.com',
      password: '123456'
    });

    component.children.at(0).patchValue({
      name: 'Maria',
      gender: 'F',
      birthDate: '2020-01-01',
    });

    // Seleção da turma pelo DOM (select + change): exercita o fluxo real do
    // formulário com [ngValue], em vez de pular direto para o patchValue.
    // O SelectControlValueAccessor do Reactive Forms sincroniza o valor
    // selecionado de volta para o control via evento `change`.
    fixture.detectChanges();
    const select = fixture.nativeElement.querySelector('#class0') as HTMLSelectElement;
    const option = Array.from(select.options).find((o) => o.textContent?.trim() === 'Turma G')!;
    option.selected = true;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(component.children.at(0).get('classroomId')?.value).toBe(7);

    component.register();

    const req = httpMock.expectOne(`${api_service}/director/families`);
    const body = req.request.body as { children: { classroomId: unknown }[] };
    expect(typeof body.children[0].classroomId).toBe('number');
    expect(body.children[0].classroomId).toBe(7);
    req.flush({ name: 'Família Silva' });
  });

  it('deve bloquear submit quando a opção "sem seleção" do select de turma é escolhida via DOM', () => {
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/director/classrooms`).flush([
      { id: 1, name: 'Turma A' },
      { id: 2, name: 'Turma B' }
    ]);

    component.form.patchValue({
      name: 'João',
      lastName: 'Silva',
      email: 'joao@test.com',
      password: '123456'
    });
    component.children.at(0).patchValue({
      name: 'Maria',
      gender: 'F',
      birthDate: '2020-01-01'
    });

    // Seleciona primeiro uma turma válida e depois a opção vazia (sem
    // seleção) através do DOM, simulando o usuário real.
    fixture.detectChanges();
    const select = fixture.nativeElement.querySelector('#class0') as HTMLSelectElement;
    const emptyOption = Array.from(select.options).find(
      (o) => o.textContent?.trim() === 'Selecione a turma'
    )!;
    expect(emptyOption).toBeTruthy();
    emptyOption.selected = true;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    // O control volta a ser `null` (Validators.required) — sem seleção.
    expect(component.children.at(0).get('classroomId')?.value).toBeNull();
    expect(component.form.invalid).toBe(true);

    // Submissão impedida: nenhum POST é disparado.
    component.register();
    fixture.detectChanges();

    httpMock.expectNone(() => true);
    expect(component.salvando()).toBeFalse();
  });

  it('should handle error when registering family fails', () => {
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/director/classrooms`).flush([{ id: 1, name: 'Turma A' }]);

    component.form.patchValue({
      name: 'João',
      lastName: 'Silva',
      email: 'joao@test.com',
      password: '123456'
    });

    component.children.at(0).patchValue({
      name: 'Maria',
      gender: 'F',
      birthDate: '2020-01-01',
      classroomId: 1
    });

    component.register();

    const req = httpMock.expectOne(`${api_service}/director/families`);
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

    component.children.at(0).patchValue({
      name: 'Maria',
      gender: 'F',
      birthDate: '2020-01-01',
      classroomId: 1
    });

    component.register();

    const req = httpMock.expectOne(`${api_service}/director/families`);
    req.flush({ name: 'Família Silva' });

    expect(component.form.get('name')?.value).toBe('');
    expect(component.children.length).toBe(1);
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
    expect(component.classrooms().length).toBe(1);
    expect(component.classrooms()[0].name).toBe('Turma A');
  });
});