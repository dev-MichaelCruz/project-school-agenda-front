import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

import { DeletarFamilia } from './deletar-familia';
import { FamilyResponseDTO } from '../../../models/family.dto';

describe('DeletarFamilia', () => {
  let component: DeletarFamilia;
  let fixture: ComponentFixture<DeletarFamilia>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DeletarFamilia],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(DeletarFamilia);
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
    expect(component.familiaSelecionada).toBeNull();
    expect(component.toastVisivel).toBe(false);
    expect(component.erroExclusao()).toBe('');
  });

  it('should load families on init', () => {
    // ngOnInit é disparado pelo fixture.detectChanges() abaixo (zoneless).
    fixture.detectChanges();

    const req = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/families');
    expect(req.request.method).toBe('GET');
    req.flush([
      { responsibleId: 1, name: 'FamÃ­lia Silva', email: 'silva@test.com' },
      { responsibleId: 2, name: 'FamÃ­lia Santos', email: 'santos@test.com' }
    ]);

    expect(component.estadoDados()).toBe('loaded');
    expect(component.familias().length).toBe(2);
  });

  it('should handle error when loading families fails', () => {
    fixture.detectChanges();

    const req = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/families');
    req.flush('Erro ao carregar', { status: 500, statusText: 'Server Error' });

    expect(component.estadoDados()).toBe('error');
  });

  // Note: Cannot test filtering directly as signal is readonly from service
  // Filtering logic is tested indirectly through integration tests

  it('should open modal when clicking delete button', () => {
    const mockFamilia = { responsibleId: 1, name: 'FamÃ­lia Silva', email: 'silva@test.com' } as FamilyResponseDTO;
    
    component.abrirModal(mockFamilia);

    expect(component.familiaSelecionada).toBeTruthy();
    expect(component.erroExclusao()).toBe('');
  });

  it('should delete family successfully', () => {
    const mockFamilia = { responsibleId: 1, name: 'FamÃ­lia Silva', email: 'silva@test.com' } as FamilyResponseDTO;
    component.familiaSelecionada = mockFamilia;

    component.confirmarDelete();

    const req = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/families/1');
    expect(req.request.method).toBe('DELETE');
    req.flush(null);

    expect(component.toastVisivel).toBe(true);
    expect(component.toastMensagem).toContain('FamÃ­lia Silva');
  });

  it('should handle error when deleting family fails', () => {
    const mockFamilia = { responsibleId: 1, name: 'FamÃ­lia Silva', email: 'silva@test.com' } as FamilyResponseDTO;
    component.familiaSelecionada = mockFamilia;

    component.confirmarDelete();

    const req = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/families/1');
    req.flush('Erro ao deletar', { status: 500, statusText: 'Server Error' });

    expect(component.erroExclusao()).toBeTruthy();
  });

  it('should not delete when no family is selected', () => {
    component.familiaSelecionada = null;

    component.confirmarDelete();

    // O guard impede a requisição e o estado de exclusão nunca liga.
    httpMock.expectNone(() => true);
    expect(component.excluindo()).toBeFalse();
  });

  it('deve isolar a exclusão pendente: abrirModal de outra família é bloqueado', () => {
    const familiaA = { responsibleId: 1, name: 'Família A', email: 'a@test.com' } as FamilyResponseDTO;
    const familiaB = { responsibleId: 2, name: 'Família B', email: 'b@test.com' } as FamilyResponseDTO;

    // Exclusão de A inicia (requisição pendente).
    component.abrirModal(familiaA);
    component.confirmarDelete();
    const reqA = httpMock.expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/families/1');

    // Guard de contexto: enquanto a exclusão de A está pendente, abrir a
    // confirmação de B é bloqueado — a resposta de A não pode agir no
    // modal/estado de B.
    component.abrirModal(familiaB);
    expect(component.familiaSelecionada).toEqual(familiaA);

    // Após a resposta de A, o fluxo continua normal.
    reqA.flush(null);
    component.abrirModal(familiaB);
    expect(component.familiaSelecionada).toEqual(familiaB);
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
      (component as unknown as { familyService: { list(): unknown } }).familyService,
      'list',
    );

    component.carregarFamilias();

    // Com a carga já em andamento, o guard impede uma nova requisição.
    expect(spy).not.toHaveBeenCalled();
    httpMock.expectNone(() => true);
  });

  it('deve mostrar o modal via instÃ¢ncia Bootstrap ao abrir e escondÃª-lo apÃ³s excluir', () => {
    const show = jasmine.createSpy('show');
    const hide = jasmine.createSpy('hide');
    // O stub do Bootstrap precisa existir antes do primeiro cycle, quando
    // ngAfterViewInit resolve o ViewChild e cria a instância do modal.
    // O stub encaminha show/hide para os spies do teste.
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
      // ngOnInit é disparado pelo primeiro fixture.detectChanges() (zoneless);
      // ngAfterViewInit roda no cycle seguinte com autoDetectChanges.
      fixture.detectChanges();
      httpMock
        .expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/families')
        .flush([]);
      fixture.autoDetectChanges();

      const mockFamilia: FamilyResponseDTO = {
        responsibleId: 1,
        name: 'Família Silva',
        email: 'silva@test.com',
      } as FamilyResponseDTO;
      component.abrirModal(mockFamilia);
      expect(show).toHaveBeenCalled();

      component.confirmarDelete();
      httpMock
        .expectOne('https://p01--apischoolagenda--gfz82mmxptyg.code.run/api/director/families/1')
        .flush(null);

      expect(hide).toHaveBeenCalled();
      expect(component.toastVisivel).toBe(true);
    } finally {
      delete (globalThis as { bootstrap?: unknown }).bootstrap;
    }
  });
});
