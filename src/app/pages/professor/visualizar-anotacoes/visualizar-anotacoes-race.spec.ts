import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';

import { VisualizarAnotacoesComponent } from './visualizar-anotacoes';
import { AuthService } from '../../../services/auth.service';
import { roleEnum } from '../../../types/role';
import { api_service } from '../../../services/base-url';
import { NoteDTO } from '../../../models/notes.dto';
import { saveSession, clearSession } from '../../../services/session-storage';
import { NotesService } from '../../../services/notes/notes.service';

function notaDTO(overrides: Partial<NoteDTO> & { id: number; content: string }): NoteDTO {
  return {
    studentId: 5,
    studentName: 'Aluno A',
    authorId: 9,
    authorName: 'Prof. João',
    authorRole: 'TEACHER',
    title: 'Anotação',
    type: 'BEHAVIOR',
    status: 'OPEN',
    visibleToResponsible: true,
    createdAt: '2024-01-01T12:00:00Z',
    updatedAt: '2024-01-01T12:00:00Z',
    images: [],
    ...overrides,
  };
}

describe('VisualizarAnotacoesComponent — concorrência GET × PATCH', () => {
  let component: VisualizarAnotacoesComponent;
  let fixture: ComponentFixture<VisualizarAnotacoesComponent>;
  let httpMock: HttpTestingController;
  let authService: AuthService;
  let notesService: NotesService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [VisualizarAnotacoesComponent],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(VisualizarAnotacoesComponent);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    notesService = TestBed.inject(NotesService);

    // Estado inicial real: sessão válida de responsável com um aluno,
    // anotações abertas carregadas e a nota selecionada (detalhe aberto).
    saveSession({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    authService['_session'].set({ token: 'fake-token', role: roleEnum.RESPONSIBLE });
    fixture.detectChanges();
    httpMock.expectOne(`${api_service}/students/my/responsible`).flush([
      { id: 5, name: 'Aluno A', gender: 'MALE' },
    ]);

    component.selecionarAluno({ id: 5, name: 'Aluno A' });
    httpMock.expectOne(`${api_service}/notes/student/5`).flush([
      notaDTO({ id: 1, content: 'Nota 1', authorRole: 'TEACHER' }),
    ]);

    component.selecionar(1);
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
    sessionStorage.clear();
  });

  it('fluxo completo de produção: fechar detalhe → atualizar → PATCH responde → GET obsoleta não desfaz a escrita', () => {
    // 1. Sessão válida, aluno carregado, nota OPEN na lista e detalhe aberto
    //    (garantido no beforeEach).
    expect(component.selecionadaId()).toBe(1);
    expect(notesService.notes()[0].lida).toBeFalse();
    expect(notesService.notes()[0].raw.status).toBe('OPEN');

    // 2. Usuário marca como lida: PATCH pendente.
    component.marcarComoLida();
    const patch = httpMock.expectOne(`${api_service}/notes/1`);
    expect(patch.request.method).toBe('PATCH');
    expect(component.atualizandoLida()).toBeTrue();

    // 3. Usuário fecha o detalhe ANTES da resposta do PATCH.
    component.fecharView();
    expect(component.selecionadaId()).toBeNull();

    // 4. Usuário atualiza as anotações (nova GET em voo, ainda pendente).
    component.atualizarAnotacoes();
    const getRecarga = httpMock.match(`${api_service}/notes/student/5`);

    // 5. PATCH responde com SUCESSO (a escrita foi confirmada no servidor).
    patch.flush(null);
    fixture.detectChanges();

    // 6. Verificação IMEDIATA (GET ainda pendente): o cache local já deve
    //    refletir a escrita confirmada — o próprio service sincroniza o
    //    cache no sucesso do PATCH, sem responsabilidade do componente.
    expect(notesService.notes()[0].lida).toBeTrue();
    expect(notesService.notes()[0].raw.status).toBe('RESOLVED');

    // 7. Se a GET não foi cancelada, ela responde com o DTO ANTIGO (OPEN —
    //    snapshot do servidor antes da escrita). Uma leitura comprovadamente
    //    obsoleta (iniciada antes da escrita confirmada) NÃO pode desfazer
    //    a escrita no cache local.
    if (getRecarga.length > 0) {
      getRecarga[0].flush([notaDTO({ id: 1, content: 'Nota 1', authorRole: 'TEACHER' })]);
    }
    fixture.detectChanges();

    // 8. Re-verificação: a nota continua RESOLVED em lida E raw.status.
    expect(notesService.notes()[0].lida).toBeTrue();
    expect(notesService.notes()[0].raw.status).toBe('RESOLVED');

    // 9. O detalhe permanece fechado: o fluxo de dados não reabre a view.
    expect(component.selecionadaId()).toBeNull();
    expect(component.anotacaoSelecionada()).toBeNull();

    // 10. A flag de submit duplicado foi limpa pelo finalize.
    expect(component.atualizandoLida()).toBeFalse();
  });

  it('GET respondendo ANTES do PATCH: a resposta legítima é aplicada e o PATCH confirma depois', () => {
    component.marcarComoLida();
    const patch = httpMock.expectOne(`${api_service}/notes/1`);

    component.atualizarAnotacoes();
    const getRecarga = httpMock.expectOne(`${api_service}/notes/student/5`);

    // GET (legítima, ainda sem escrita confirmada) responde OPEN.
    getRecarga.flush([notaDTO({ id: 1, content: 'Nota 1', authorRole: 'TEACHER' })]);
    fixture.detectChanges();
    expect(notesService.notes()[0].lida).toBeFalse();

    // PATCH confirma: o cache local é sincronizado pelo próprio service.
    patch.flush(null);
    fixture.detectChanges();
    expect(notesService.notes()[0].lida).toBeTrue();
    expect(notesService.notes()[0].raw.status).toBe('RESOLVED');
  });

  it('PATCH respondendo ANTES de uma GET obsoleta já em voo: leitura iniciada antes da escrita é descartada no cache', () => {
    // GET obsoleta em voo ANTES do PATCH confirmar.
    component.atualizarAnotacoes();
    const staleGet = httpMock.expectOne(`${api_service}/notes/student/5`);

    component.marcarComoLida();
    const patch = httpMock.expectOne(`${api_service}/notes/1`);
    patch.flush(null);
    fixture.detectChanges();
    expect(notesService.notes()[0].lida).toBeTrue();

    // A GET obsoleta responde com OPEN: não desfaz a escrita confirmada.
    staleGet.flush([notaDTO({ id: 1, content: 'Nota 1', authorRole: 'TEACHER' })]);
    fixture.detectChanges();
    expect(notesService.notes()[0].lida).toBeTrue();
    expect(notesService.notes()[0].raw.status).toBe('RESOLVED');
  });

  it('falha do PATCH não registra escrita: GET posterior aplica o estado real do servidor', () => {
    component.marcarComoLida();
    const patch = httpMock.expectOne(`${api_service}/notes/1`);
    patch.flush('Erro', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    // Sem escrita confirmada: o cache permanece como estava.
    expect(notesService.notes()[0].lida).toBeFalse();
    expect(component.atualizandoLida()).toBeFalse();

    // Nova leitura legítima: o DTO OPEN do servidor é aplicado sem contestação.
    component.atualizarAnotacoes();
    httpMock
      .expectOne(`${api_service}/notes/student/5`)
      .flush([notaDTO({ id: 1, content: 'Nota 1', authorRole: 'TEACHER' })]);
    expect(notesService.notes()[0].lida).toBeFalse();
    expect(notesService.notes()[0].raw.status).toBe('OPEN');
  });

  it('leitura legítima COM CONFIRMAÇÃO remove o registro antigo (proteção não é permanente)', () => {
    component.marcarComoLida();
    httpMock.expectOne(`${api_service}/notes/1`).flush(null);
    fixture.detectChanges();
    expect(notesService.notes()[0].lida).toBeTrue();

    // O servidor confirma a escrita (outro ator ou o próprio PATCH foi
    // propagado): uma leitura NOVA, iniciada após a escrita concluída,
    // responde com o DTO já RESOLVED — o registro cumpriu seu papel e é
    // removido (a proteção não é permanente).
    component.atualizarAnotacoes();
    httpMock
      .expectOne(`${api_service}/notes/student/5`)
      .flush([notaDTO({ id: 1, content: 'Nota 1', authorRole: 'TEACHER', status: 'RESOLVED' })]);
    fixture.detectChanges();

    expect(notesService.notes()[0].lida).toBeTrue();
    expect(notesService.notes()[0].raw.status).toBe('RESOLVED');
  });

  it('reversão do servidor para OPEN mantém a proteção até o aluno dono responder', () => {
    component.marcarComoLida();
    httpMock.expectOne(`${api_service}/notes/1`).flush(null);
    fixture.detectChanges();
    expect(notesService.notes()[0].lida).toBeTrue();

    // Semântica consolidada (rodada 5): a escrita confirmada persiste até
    // uma leitura do aluno dono COM DTO confirmatório. Uma leitura que
    // retorna DTO divergente (reversão do servidor, snapshot antigo ou
    // outra causa) NÃO desfaz a escrita no cache local — a reconciliação
    // aplica a escrita confirmada sobre o DTO.
    component.atualizarAnotacoes();
    httpMock
      .expectOne(`${api_service}/notes/student/5`)
      .flush([notaDTO({ id: 1, content: 'Nota 1', authorRole: 'TEACHER', status: 'OPEN' })]);
    fixture.detectChanges();

    expect(notesService.notes()[0].lida).toBeTrue();
    expect(notesService.notes()[0].raw.status).toBe('RESOLVED');
  });

  it('logout durante PATCH pendente: o PATCH não repopula o cache após a sessão ser encerrada', () => {
    component.marcarComoLida();
    const patch = httpMock.expectOne(`${api_service}/notes/1`);

    // Logout enquanto a escrita está pendente: cache e sessão invalidados.
    notesService.clearCache();
    clearSession();
    authService['_session'].set(null);
    fixture.detectChanges();

    // O PATCH da sessão antiga responde com sucesso APÓS o logout: os
    // efeitos locais (registro de escrita confirmada e sincronização do
    // cache) NÃO podem ocorrer — a próxima sessão não herda estado velho.
    patch.flush(null);

    expect(notesService.notes()).toEqual([]);

    // Fecha o detalhe para liberar a navegação e faz uma leitura NOVA na
    // nova sessão: o DTO é aplicado sem contestação da escrita antiga.
    component.fecharView();
    component.selecionarAluno({ id: 5, name: 'Aluno A' });
    httpMock.expectOne(`${api_service}/notes/student/5`).flush([
      notaDTO({ id: 1, content: 'Nota 1', authorRole: 'TEACHER' }),
    ]);
    expect(notesService.notes()[0].lida).toBeFalse();
    expect(notesService.notes()[0].raw.status).toBe('OPEN');
  });

  it('troca de sessão durante PATCH pendente: a escrita da sessão antiga não atua no cache da nova', () => {
    component.marcarComoLida();
    const patch = httpMock.expectOne(`${api_service}/notes/1`);

    // Troca de usuário (novo token) enquanto a escrita está pendente.
    saveSession({ token: 'novo-token', role: roleEnum.RESPONSIBLE });
    authService['_session'].set({ token: 'novo-token', role: roleEnum.RESPONSIBLE });
    notesService.clearCache();
    fixture.detectChanges();

    patch.flush(null);

    // A escrita da sessão antiga não registrou nada: fecha o detalhe
    // (libera a navegação) e uma leitura nova do mesmo aluno aplica o DTO
    // OPEN do servidor sem contestação.
    component.fecharView();
    component.selecionarAluno({ id: 5, name: 'Aluno A' });
    httpMock.expectOne(`${api_service}/notes/student/5`).flush([
      notaDTO({ id: 1, content: 'Nota 1', authorRole: 'TEACHER' }),
    ]);
    expect(notesService.notes()[0].lida).toBeFalse();
    expect(notesService.notes()[0].raw.status).toBe('OPEN');
  });

  it('clearCache durante operação pendente: GET obsoleta em voo não repopula o cache', () => {
    component.atualizarAnotacoes();
    const staleGet = httpMock.expectOne(`${api_service}/notes/student/5`);

    // Invalidação do cache (logout/troca de aluno) com a GET ainda pendente.
    notesService.clearCache();

    // A resposta em voo não pode repopular um cache já invalidado.
    staleGet.flush([notaDTO({ id: 1, content: 'Nota 1', authorRole: 'TEACHER' })]);
    expect(notesService.notes()).toEqual([]);
  });
});