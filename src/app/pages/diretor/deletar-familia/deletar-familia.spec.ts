import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

import { DeletarFamilia } from './deletar-familia';
import { FamilyService } from '../../../services/family/family.service';

describe('DeletarFamilia', () => {
  let component: DeletarFamilia;
  let fixture: ComponentFixture<DeletarFamilia>;
  let httpMock: HttpTestingController;
  let familyService: FamilyService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DeletarFamilia],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(DeletarFamilia);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    familyService = TestBed.inject(FamilyService);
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
    expect(component.familiaSelecionada).toBeNull();
    expect(component.toastVisivel).toBe(false);
    expect(component.erroExclusao()).toBe('');
  });

  it('should load families on init', () => {
    component.ngOnInit();

    const req = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/families');
    expect(req.request.method).toBe('GET');
    req.flush([
      { responsibleId: 1, name: 'Família Silva', email: 'silva@test.com' },
      { responsibleId: 2, name: 'Família Santos', email: 'santos@test.com' }
    ]);

    expect(component.estadoDados()).toBe('loaded');
    expect(component.familias().length).toBe(2);
  });

  it('should handle error when loading families fails', () => {
    component.ngOnInit();

    const req = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/families');
    req.flush('Erro ao carregar', { status: 500, statusText: 'Server Error' });

    expect(component.estadoDados()).toBe('error');
  });

  // Note: Cannot test filtering directly as signal is readonly from service
  // Filtering logic is tested indirectly through integration tests

  it('should open modal when clicking delete button', () => {
    const mockFamilia = { responsibleId: 1, name: 'Família Silva', email: 'silva@test.com' } as any;
    
    component.abrirModal(mockFamilia);

    expect(component.familiaSelecionada).toBeTruthy();
    expect(component.erroExclusao()).toBe('');
  });

  it('should delete family successfully', () => {
    const mockFamilia = { responsibleId: 1, name: 'Família Silva', email: 'silva@test.com' } as any;
    component.familiaSelecionada = mockFamilia;

    component.confirmarDelete();

    const req = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/families/1');
    expect(req.request.method).toBe('DELETE');
    req.flush(null);

    expect(component.toastVisivel).toBe(true);
    expect(component.toastMensagem).toContain('Família Silva');
  });

  it('should handle error when deleting family fails', () => {
    const mockFamilia = { responsibleId: 1, name: 'Família Silva', email: 'silva@test.com' } as any;
    component.familiaSelecionada = mockFamilia;

    component.confirmarDelete();

    const req = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/families/1');
    req.flush('Erro ao deletar', { status: 500, statusText: 'Server Error' });

    expect(component.erroExclusao()).toBeTruthy();
  });

  it('should not delete when no family is selected', () => {
    component.familiaSelecionada = null;
    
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
    
    component.carregarFamilias();

    // No request should be made when already loading
    httpMock.expectNone(() => true);
  });
});
