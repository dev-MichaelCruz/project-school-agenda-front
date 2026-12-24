import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

import { VisualizarAnotacoesComponent } from './visualizar-anotacoes';
import { AuthService } from '../../../services/auth.service';
import { roleEnum } from '../../../types/role';
import { api_service } from '../../../services/base-url';
import { saveSession } from '../../../services/session-storage';

/**
 * Regressões do item 7 do checklist P1: retry após HTTP 500 e após
 * timeout, garantindo que o usuário consegue tentar novamente e o fluxo
 * principal sobrevive ao erro (subjects permanecem vivos).
 */
describe('VisualizarAnotacoes — retry após erro', () => {
  let component: VisualizarAnotacoesComponent;
  let fixture: ComponentFixture<VisualizarAnotacoesComponent>;
  let httpMock: HttpTestingController;
  let authService: AuthService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [VisualizarAnotacoesComponent],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(VisualizarAnotacoesComponent);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);

    saveSession({ token: 'fake-token', role: roleEnum.TEACHER });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.TEACHER });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/classrooms/my/teacher`).flush({ classrooms: [] });
  });

  afterEach(() => {
    httpMock.verify();
    sessionStorage.clear();
  });

  it('deve permitir nova tentativa bem-sucedida após HTTP 500 no carregamento de alunos', () => {
    // Primeira tentativa falha com 500 → estado de erro visível.
    component.selecionarTurma({ id: 1, name: 'Turma A' });
    httpMock
      .expectOne(`${api_service}/classrooms/1/students`)
      .flush('Erro', { status: 500, statusText: 'Server Error' });

    expect(component.estadoAlunos()).toBe('error');

    // Retry: atualizarAlunos() reemite no subject (fluxo principal vivo).
    component.atualizarAlunos();
    expect(component.estadoAlunos()).toBe('loading');

    httpMock
      .expectOne(`${api_service}/classrooms/1/students`)
      .flush({ students: [{ id: 5, name: 'Aluno A' }] });
    fixture.detectChanges();

    expect(component.estadoAlunos()).toBe('loaded');
    expect(component.etapa()).toBe('aluno');
  });

  it('deve permitir nova tentativa bem-sucedida após timeout no carregamento de alunos', () => {
    jasmine.clock().install();
    try {
      // Primeira tentativa esgota o prazo → estado de timeout visível.
      component.selecionarTurma({ id: 1, name: 'Turma A' });
      httpMock.expectOne(`${api_service}/classrooms/1/students`);

      jasmine.clock().tick(60_000 + 1);
      expect(component.estadoAlunos()).toBe('timeout');

      // Retry após o timeout: nova requisição dispara e responde com sucesso.
      component.atualizarAlunos();
      expect(component.estadoAlunos()).toBe('loading');

      const req = httpMock.expectOne(`${api_service}/classrooms/1/students`);
      req.flush({ students: [{ id: 5, name: 'Aluno A' }] });
      fixture.detectChanges();

      expect(component.estadoAlunos()).toBe('loaded');
      expect(component.etapa()).toBe('aluno');
    } finally {
      jasmine.clock().uninstall();
    }
  });
});