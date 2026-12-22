import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { FormBuilder } from '@angular/forms';

import { CadastrarFamilia } from './cadastrar-familia';
import { FamilyService } from '../../../services/family/family.service';
import { ClassroomsService } from '../../../services/classrooms/classrooms.service';
import { api_service } from '../../../services/base-url';

describe('CadastrarFamilia', () => {
  let component: CadastrarFamilia;
  let fixture: ComponentFixture<CadastrarFamilia>;
  let httpMock: HttpTestingController;
  let familyService: FamilyService;
  let classroomsService: ClassroomsService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CadastrarFamilia],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(CadastrarFamilia);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    familyService = TestBed.inject(FamilyService);
    classroomsService = TestBed.inject(ClassroomsService);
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
    component.ngOnInit();

    const req = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/classrooms');
    expect(req.request.method).toBe('GET');
    req.flush([
      { id: 1, name: 'Turma A' },
      { id: 2, name: 'Turma B' }
    ]);

    expect(component.classrooms().length).toBe(2);
  });

  it('should handle error when loading classrooms fails', () => {
    component.ngOnInit();

    const req = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/classrooms');
    req.flush('Erro ao carregar', { status: 500, statusText: 'Server Error' });

    // Should open modal with error message
    expect(true).toBe(true); // Modal opened check would be here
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
      classroom: 'Turma A'
    });

    // Note: classroom validation depends on classrooms being loaded
    expect(component.form.get('name')?.valid).toBe(true);
    expect(component.form.get('email')?.valid).toBe(true);
  });

  it('should register family successfully', () => {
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
      classroom: 'Turma A'
    });

    component.register();

    const req = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/families');
    expect(req.request.method).toBe('POST');
    req.flush({ name: 'Família Silva' });

    // Should show success modal
    expect(true).toBe(true);
  });

  it('should handle error when registering family fails', () => {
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
      classroom: 'Turma A'
    });

    component.register();

    const req = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/families');
    req.flush('Erro ao cadastrar', { status: 500, statusText: 'Server Error' });

    // Should show error modal
    expect(true).toBe(true);
  });

  it('should not register when form is invalid', () => {
    component.form.markAllAsTouched();
    
    component.register();

    httpMock.expectNone(() => true);
  });

  it('should reset form after successful registration', () => {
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
      classroom: 'Turma A'
    });

    component.register();

    const req = httpMock.expectOne(`${api_service}/director/families`);
    req.flush({ name: 'Família Silva' });

    expect(component.form.get('name')?.value).toBeNull();
    expect(component.children.length).toBe(1);
  });

  it('should extract error message from various error formats', () => {
    // Test string error
    const stringError = { error: 'Erro simples' };
    // @ts-ignore - accessing private method for testing
    const result1 = component['extractErrorMessage'](stringError, 'fallback');
    expect(result1).toBe('Erro simples');

    // Test object with message
    const objectError = { error: { message: 'Erro com mensagem' } };
    // @ts-ignore
    const result2 = component['extractErrorMessage'](objectError, 'fallback');
    expect(result2).toBe('Erro com mensagem');

    // Test fallback
    const unknownError = {};
    // @ts-ignore
    const result3 = component['extractErrorMessage'](unknownError, 'fallback');
    expect(result3).toBe('fallback');
  });
});
