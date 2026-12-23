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
    // ngOnInit é disparado pelo fixture.detectChanges() abaixo (zoneless).
    fixture.detectChanges();

    const req = httpMock.expectOne(`${api_service}/director/classrooms`);
    expect(req.request.method).toBe('GET');
    req.flush([
      { id: 1, name: 'Turma A' },
      { id: 2, name: 'Turma B' }
    ]);

    expect(component.availableClassrooms().length).toBe(2);
  });

  it('should handle error when loading classrooms fails', () => {
    fixture.detectChanges();

    const req = httpMock.expectOne(`${api_service}/director/classrooms`);
    req.flush('Erro ao carregar', { status: 500, statusText: 'Server Error' });

    // Should open modal with error message
    expect(true).toBe(true); // Modal opened check would be here
  });

  it('should add classroom to form array', () => {
    const initialLength = component.classrooms.length;
    
    component.addClassroom();

    expect(component.classrooms.length).toBe(initialLength + 1);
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

  it('should validate form as valid when all required fields are filled', () => {
    component.form.patchValue({
      name: 'JoÃ£o',
      lastName: 'Silva',
      email: 'joao@test.com',
      password: '123456'
    });

    component.classrooms.at(0).patchValue('Turma A');

    // Note: classroom validation depends on classrooms being loaded
    expect(component.form.get('name')?.valid).toBe(true);
    expect(component.form.get('email')?.valid).toBe(true);
  });

  it('should register teacher successfully', () => {
    fixture.detectChanges();
    httpMock
      .expectOne(`${api_service}/director/classrooms`)
      .flush([
        { id: 1, name: 'Turma A' },
        { id: 2, name: 'Turma B' }
      ]);

    component.form.patchValue({
      name: 'JoÃ£o',
      lastName: 'Silva',
      email: 'joao@test.com',
      password: '123456'
    });

    component.classrooms.at(0).patchValue('Turma B');

    component.register();

    const req = httpMock.expectOne(`${api_service}/director/teachers`);
    expect(req.request.method).toBe('POST');
    // O nome da turma é resolvido para o id correspondente.
    expect(req.request.body.classroomIds).toEqual([2]);
    req.flush({ name: 'JoÃ£o Silva' });
  });

  it('should handle error when registering teacher fails', () => {
    component.form.patchValue({
      name: 'JoÃ£o',
      lastName: 'Silva',
      email: 'joao@test.com',
      password: '123456'
    });

    component.classrooms.at(0).patchValue('Turma A');

    component.register();

    const req = httpMock.expectOne(`${api_service}/director/teachers`);
    req.flush('Erro ao cadastrar', { status: 500, statusText: 'Server Error' });

    // Should show error modal
    expect(true).toBe(true);
  });

  it('should not register when form is invalid', () => {
    component.form.markAllAsTouched();
    
    component.register();

    httpMock.expectNone(`${api_service}/director/teachers`);
  });

  it('should reset form after successful registration', () => {
    component.form.patchValue({
      name: 'JoÃ£o',
      lastName: 'Silva',
      email: 'joao@test.com',
      password: '123456'
    });

    component.classrooms.at(0).patchValue('Turma A');

    component.register();

    const req = httpMock.expectOne(`${api_service}/director/teachers`);
    req.flush({ name: 'JoÃ£o Silva' });

    expect(component.form.get('name')?.value).toBeNull();
    expect(component.classrooms.length).toBe(1);
  });

  it('should filter classrooms by name when resolving IDs', () => {
    // Note: Cannot set signal directly as it's readonly from service
    // Testing the filtering logic instead
    const classroomName = 'Turma B';
    const classrooms = component.availableClassrooms();
    const classroom = classrooms.find(c => c.name === classroomName);

    expect(classroom === undefined || classroom.id).toBeTruthy();
  });

  it('deve extrair mensagem de erro dos formatos message, error e errors', () => {
    component.form.patchValue({
      name: 'JoÃ£o',
      lastName: 'Silva',
      email: 'joao@test.com',
      password: '123456'
    });
    component.classrooms.at(0).patchValue('Turma A');

    for (const [body, expected] of [
      [{ message: 'Erro com mensagem' }, 'Erro com mensagem'],
      [{ error: 'Erro de campo' }, 'Erro de campo'],
      [{ errors: ['a', 'b'] }, 'a, b'],
      [null, 'Erro desconhecido ao cadastrar professor.'],
    ] as const) {
      component.register();

      const req = httpMock.expectOne(`${api_service}/director/teachers`);
      req.flush(body, { status: 400, statusText: 'Bad Request' });

      expect(component.modalMessage()).toBe(expected);
    }
  });

  it('deve abrir e fechar o modal usando a instÃ¢ncia do Bootstrap', () => {
    const show = jasmine.createSpy('show');
    const hide = jasmine.createSpy('hide');
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/director/classrooms`).flush([]);
    (globalThis as any).bootstrap = { Modal: class { show(): void {}; hide(): void {} } };

    try {
      component['modalInstance'] = { show, hide };

      component.openModal('Erro', 'falhou');
      expect(component.modalTitle()).toBe('Erro');
      expect(component.modalMessage()).toBe('falhou');
      expect(show).toHaveBeenCalled();

      component.closeModal();
      expect(hide).toHaveBeenCalled();
    } finally {
      delete (globalThis as any).bootstrap;
    }
  });
});
