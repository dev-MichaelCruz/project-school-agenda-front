import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  ViewChild,
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, switchMap, map, timeout, TimeoutError, catchError, takeUntil, take, finalize } from 'rxjs';
import { ListToolbar } from '../../../components/list-toolbar/list-toolbar';
import { DataFeedback } from '../../../components/data-feedback/data-feedback';
import { DATA_LOAD_TIMEOUT_MS, DataLoadState } from '../../../utils/data-load-state';
import { matchesSearch } from '../../../utils/search';

import { AnotacaoCardComponent } from './anotacao-card/anotacao-card.component';
import { AnotacoesViewComponent } from './anotacoes-view/anotacoes-view.component';
import { SelecionarAlunoComponent } from '../adicionar-anotacoes/selecionar-aluno/selecionar-aluno.component';
import { SelecionarTurmaComponent } from '../adicionar-anotacoes/selecionar-turma/selecionar-turma.component';

import { AuthService } from '../../../services/auth.service';
import { roleEnum } from '../../../types/role';

import { NotesService } from '../../../services/notes/notes.service';
import { StudentsService } from '../../../services/students/students.service';
import { ClassroomsService } from '../../../services/classrooms/classrooms.service';

import { Note } from '../../../models/notes.dto';
import { Classroom } from '../../../models/classrooms.dto';
import { SelectableAluno } from '../../../models/selectable';
import { StatusModal } from '../../../components/modal/status-modal';
import { focusMainHeading } from '../../../utils/focus-management';
import { extractErrorMessage } from '../../../utils/http-error';

@Component({
  selector: 'app-visualizar-anotacoes',
  standalone: true,
  imports: [
    CommonModule,
    AnotacaoCardComponent,
    AnotacoesViewComponent,
    SelecionarAlunoComponent,
    SelecionarTurmaComponent,
    ListToolbar,
    DataFeedback,
    StatusModal,
  ],
  styleUrls: ['./visualizar-anotacoes.component.scss'],
  templateUrl: './visualizar-anotacoes.component.html',
})
export class VisualizarAnotacoesComponent {

  private readonly auth = inject(AuthService);
  private readonly notesService = inject(NotesService);
  private readonly studentsService = inject(StudentsService);
  private readonly classroomsService = inject(ClassroomsService);
  private readonly destroyRef = inject(DestroyRef);

  role = this.auth.role;
  roleEnum = roleEnum;

  etapa = signal<'turma' | 'aluno' | 'lista'>('turma');

  /** Fonte única da verdade: os signals dos services. */
  turmas = this.classroomsService.classrooms;
  alunos = this.studentsService.students;

  turmaSelecionada = signal<Classroom | null>(null);
  alunoSelecionado = signal<SelectableAluno | null>(null);

  /** Bloqueia submits duplicados de "marcar como lida" enquanto pendente. */
  readonly atualizandoLida = signal(false);

  /** Estado de carregamento das turmas (etapa 'turma'). */
  readonly estadoTurmas = signal<DataLoadState>('idle');

  /** Estado de carregamento dos alunos (etapa 'aluno'). */
  readonly estadoAlunos = signal<DataLoadState>('idle');

  /** Estado de carregamento das anotações (etapa 'lista'). */
  readonly estadoAnotacoes = signal<DataLoadState>('idle');

  busca = signal('');

  /**
   * Derivadas do signal do service (única fonte da verdade):
   * separa as anotações entre enviadas por responsáveis e por professores.
   */
  anotacoes = computed(() =>
    this.notesService.notes().filter((nota) => nota.authorRole === roleEnum.RESPONSIBLE)
  );

  anotacoesPais = computed(() =>
    this.notesService.notes().filter((nota) => nota.authorRole === roleEnum.TEACHER)
  );

  anotacoesFiltradas = computed(() => this.filtrarAnotacoes(this.anotacoes()));
  anotacoesProfessoresFiltradas = computed(() => this.filtrarAnotacoes(this.anotacoesPais()));

  private filtrarAnotacoes(anotacoes: Note[]): Note[] {
    return anotacoes.filter((nota) =>
      matchesSearch(`${nota.data} ${nota.texto} ${nota.authorName}`, this.busca())
    );
  }

  selecionadaId = signal<number | null>(null);

  @ViewChild('statusModal', { static: true })
  readonly statusModal?: StatusModal;

  /**
   * Fluxo único de carregamento de anotações: seleção de aluno e recarga
   * manual (toolbar / pós-"marcar como lida") passam pelo mesmo Subject.
   * O switchMap cancela a requisição anterior quando o aluno muda.
   */
  private readonly carregarAnotacoes$ = new Subject<number>();

  /** Carregamento de alunos: turma (professor) ou próprios (responsável). */
  private readonly carregarAlunos$ = new Subject<number | 'meus'>();

  /** Recarga de turmas — cada emissão cancela a anterior. */
  private readonly atualizacaoTurmas$ = new Subject<void>();

  /**
   * Sinaliza a navegação para a etapa 'lista' apenas quando o carregamento
   * de anotações parte da seleção de um aluno. Recargas manuais (mesmo
   * aluno) atualizam a lista sem re-navegar nem roubar o foco.
   */
  private navegarParaLista = false;

  /**
   * Geração do fluxo de alunos: incrementada a cada emissão do
   * `carregarAlunos$` e em `voltarTurma()`. Uma resposta só é aplicada se
   * a geração não mudou desde a emissão — impede que dados de uma seleção
   * antiga avancem a etapa ou sobrescrevam o estado da seleção atual.
   */
  private geracaoAlunos = 0;

  /**
   * Cancelamento REAL das leituras em voo (alunos e anotações). Diferente
   * da geração/flag (que apenas descartam a resposta no componente), o
   * takeUntil dentro do switchMap desassina a requisição HTTP — o `tap()`
   * do service nunca roda e o cache não recebe dados obsoletos. Os subjects
   * principais permanecem vivos: o cancelamento não mata o fluxo.
   */
  private readonly cancelamentoLeitura$ = new Subject<void>();

  constructor() {

    effect(() => {

      const role = this.role();

      if (!role) return;

      // RESPONSABLE
      if (role === roleEnum.RESPONSIBLE) {
        this.etapa.set('aluno');
        this.estadoAlunos.set('loading');

        // Passa pelo Subject de alunos para ter tratamento de erro único.
        this.carregarAlunos$.next('meus');
      }

      // TEACHER
      if (role === roleEnum.TEACHER) {
        this.atualizarTurmas();
      }
    });

    // Fluxo único de anotações. Erro/timeout são tratados DENTRO do
    // switchMap: o estado é atualizado e o subject permanece vivo para
    // novas emissões (retry após 500/timeout funciona normalmente).
    this.carregarAnotacoes$.pipe(
      switchMap((alunoId) => {
        const navegando = this.navegarParaLista;
        this.navegarParaLista = false;
        return this.notesService.list(alunoId).pipe(
          // Cancelamento real: se o usuário voltou de etapa, a requisição é
          // desassina e o tap() do service não escreve no cache.
          takeUntil(this.cancelamentoLeitura$),
          timeout(DATA_LOAD_TIMEOUT_MS),
          map(() => ({ alunoId, navegando })),
          catchError((err: unknown) => {
            // só aplica erro se o aluno ainda for o contexto atual
            if (this.alunoSelecionado()?.id !== alunoId) return EMPTY;
            this.estadoAnotacoes.set(err instanceof TimeoutError ? 'timeout' : 'error');
            this.abrirModal(
              'Erro',
              err instanceof TimeoutError
                ? 'O tempo de espera para carregar as anotações esgotou.'
                : extractErrorMessage(
                    err,
                    navegando
                      ? 'Não foi possível carregar as anotações.'
                      : 'Não foi possível atualizar as anotações.',
                  ),
            );
            return EMPTY;
          }),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: ({ alunoId }) => {
        // Resposta obsoleta (usuário voltou ou selecionou outro aluno):
        // não aplica estado. A etapa já foi avançada na seleção.
        if (this.alunoSelecionado()?.id !== alunoId) return;

        // O signal do service já foi atualizado; aqui só o estado da tela.
        this.estadoAnotacoes.set('loaded');
      },
    });

    // Carregamento de alunos. Erro/timeout tratados DENTRO do switchMap
    // (o subject permanece vivo para retry). A geração é incrementada a
    // cada emissão e em `voltarTurma()`: uma resposta só é aplicada se for
    // a mais recente — dados de seleção antiga nunca avançam a etapa nem
    // sobrescrevem o estado da seleção atual.
    this.carregarAlunos$.pipe(
      switchMap((origem) => {
        const geracao = ++this.geracaoAlunos;
        const carga$ =
          origem === 'meus'
            ? this.studentsService.myStudents()
            : this.studentsService.getByClassroom(origem);

        return carga$.pipe(
          // Cancelamento real da requisição de alunos quando o usuário volta.
          takeUntil(this.cancelamentoLeitura$),
          timeout(DATA_LOAD_TIMEOUT_MS),
          map(() => ({ origem, geracao })),
          catchError((err: unknown) => {
            if (geracao !== this.geracaoAlunos) return EMPTY;
            this.estadoAlunos.set(err instanceof TimeoutError ? 'timeout' : 'error');
            this.abrirModal(
              'Erro',
              err instanceof TimeoutError
                ? 'O tempo de espera para carregar os alunos esgotou.'
                : extractErrorMessage(err, 'Não foi possível carregar os alunos.'),
            );
            return EMPTY;
          }),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: ({ origem, geracao }) => {
        // Resposta obsoleta (usuário voltou ou fez nova seleção): descarta.
        if (geracao !== this.geracaoAlunos) return;

        // Responsável: a etapa já é 'aluno'; basta o estado.
        if (origem === 'meus') {
          this.estadoAlunos.set('loaded');
          return;
        }

        // Professor: a etapa já avançou para 'aluno' na seleção (o
        // feedback de carregamento foi exibido durante o voo); aqui só o
        // estado final é aplicado. O foco do título já foi feito na
        // seleção — não se repete para não roubar o foco da resposta.
        this.estadoAlunos.set('loaded');
      },
    });

    // Recarga de turmas. Erro/timeout tratados dentro do switchMap.
    this.atualizacaoTurmas$.pipe(
      switchMap(() =>
        this.classroomsService.myClassrooms().pipe(
          timeout(DATA_LOAD_TIMEOUT_MS),
          catchError((err: unknown) => {
            this.estadoTurmas.set(err instanceof TimeoutError ? 'timeout' : 'error');
            this.abrirModal('Erro', 'Não foi possível atualizar as turmas.');
            return EMPTY;
          }),
        ),
      ),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        this.estadoTurmas.set('loaded');
      },
    });
  }

  anotacaoSelecionada = computed(() => {

    const id = this.selecionadaId();

    if (!id) return null;

    return this.notesService.notes().find((item) => item.id === id) ?? null;

  });

  selecionarTurma(turma: Classroom): void {
    this.turmaSelecionada.set(turma);
    this.alunoSelecionado.set(null);
    this.busca.set('');

    // Estado de loading já na entrada da seleção: o feedback é visível
    // imediatamente entre a seleção da turma e a resposta dos alunos.
    this.estadoAlunos.set('loading');
    // Avança para a etapa de alunos AGORA: a tela exibe o feedback de
    // carregamento durante o voo da requisição (antes, a etapa só avançava
    // no sucesso — o usuário ficava sem feedback na turma até a resposta).
    this.etapa.set('aluno');
    focusMainHeading();
    // switchMap: uma nova seleção cancela a requisição obsoleta anterior.
    this.carregarAlunos$.next(turma.id);
  }

  selecionarAluno(aluno: SelectableAluno): void {
    // Bloqueia troca de contexto durante escrita pendente ("marcar como lida"):
    // a resposta da escrita não pode atuar sobre a seleção de outro aluno.
    if (this.atualizandoLida()) return;

    this.busca.set('');
    this.selecionadaId.set(null);
    this.alunoSelecionado.set(aluno);
    this.estadoAnotacoes.set('loading');
    // Avança para a etapa de lista AGORA: o feedback de carregamento das
    // anotações é visível no DOM durante o voo da requisição (antes, a
    // etapa só avançava no sucesso — o usuário ficava sem feedback na tela
    // de alunos até a resposta). O subscribe finaliza o estado no sucesso.
    this.etapa.set('lista');
    focusMainHeading();
    // Seleção simula a navegação para a etapa 'lista' ao concluir.
    this.navegarParaLista = true;
    this.carregarAnotacoes$.next(aluno.id);
  }

  atualizarTurmas(): void {
    // switchMap: recarregamentos rápidos cancelam a requisição anterior.
    this.estadoTurmas.set('loading');
    this.atualizacaoTurmas$.next();
  }

  atualizarAlunos(): void {
    const turma = this.turmaSelecionada();
    const role = this.role();

    if (role === roleEnum.RESPONSIBLE) {
      this.estadoAlunos.set('loading');
      this.carregarAlunos$.next('meus');
      return;
    }

    if (!turma) return;

    this.estadoAlunos.set('loading');
    this.carregarAlunos$.next(turma.id);
  }

  atualizarAnotacoes(): void {
    const aluno = this.alunoSelecionado();
    if (!aluno) return;

    // Recarga manual: mesmo fluxo da seleção, mas sem re-navegar. O estado
    // 'loading' é definido aqui na entrada do fluxo (e o subscribe único
    // garante a transição completa loading → loaded).
    this.estadoAnotacoes.set('loading');
    this.carregarAnotacoes$.next(aluno.id);
  }

  voltarAluno(): void {
    // Bloqueia navegação durante escrita pendente.
    if (this.atualizandoLida()) return;

    // Cancelamento real de QUALQUER leitura em voo (anotações do aluno
    // abandonado e/ou alunos da tela): o tap() do service não roda e o
    // cache não recebe dados obsoletos.
    this.cancelamentoLeitura$.next();
    this.alunoSelecionado.set(null);
    this.selecionadaId.set(null);
    this.navegarParaLista = false;
    this.estadoAnotacoes.set('idle');
    this.etapa.set('aluno');
    focusMainHeading();
  }

  voltarTurma(): void {

    if (this.role() === roleEnum.RESPONSIBLE) {
      return;
    }

    // Bloqueia navegação durante escrita pendente.
    if (this.atualizandoLida()) return;

    // Cancelamento real das leituras pendentes + invalidação da geração.
    // O fluxo principal permanece vivo para novas emissões.
    this.cancelamentoLeitura$.next();
    this.geracaoAlunos++;
    this.turmaSelecionada.set(null);
    this.alunoSelecionado.set(null);
    this.selecionadaId.set(null);
    this.navegarParaLista = false;
    this.estadoAlunos.set('idle');
    this.estadoAnotacoes.set('idle');
    this.etapa.set('turma');
    focusMainHeading();
  }

  selecionar(id: number): void {
    this.selecionadaId.set(id);
    focusMainHeading();
  }

  fecharView(): void {
    this.selecionadaId.set(null);
    focusMainHeading();
  }

  podeMarcarComoLida(): boolean {

    const nota = this.anotacaoSelecionada();
    const role = this.role();

    if (!nota || !role) {
      return false;
    }

    // não pode marcar sua própria anotação

    if (role === nota.authorRole) {
      return false;
    }

    return true;
  }

  marcarComoLida(): void {

    const nota = this.anotacaoSelecionada();
    const aluno = this.alunoSelecionado();

    // Valida permissões (autor/role) e protege contra submit duplicado
    // enquanto a requisição está pendente.
    if (!nota || !aluno || !this.podeMarcarComoLida() || this.atualizandoLida()) return;

    this.atualizandoLida.set(true);

    // Contexto capturado ANTES da chamada: a escrita não é cancelada (o
    // servidor pode ter processado), mas seus efeitos de FEEDBACK/navegação
    // só ocorrem se o contexto de origem ainda for o atual. Os dados (cache)
    // são sincronizados em todo sucesso — a anotação foi resolvida no
    // servidor, o cache local precisa acompanhar.
    const contexto = { alunoId: aluno.id, notaId: nota.id };

    this.notesService
      .setStatus(nota.raw, 'RESOLVED')
      .pipe(
        take(1),
        // Flag de submit duplicado limpa em sucesso, erro e cancelamento
        // (finalize roda com takeUntilDestroyed também na destruição).
        finalize(() => {
          this.atualizandoLida.set(false);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({

        next: () => {
          // DADOS antes da apresentação: a escrita bem-sucedida atualiza o
          // cache do service mesmo se o detalhe já foi fechado. Sem essa
          // sincronização, a anotação permaneceria "não lida" na lista.
          this.notesService.syncStatus(contexto.notaId, 'RESOLVED');

          // FEEDBACK/navegação: só se o contexto de origem ainda for o
          // atual — o sucesso de A nunca abre modal sobre a seleção de B.
          if (!this.contextoAindaValido(contexto)) return;

          this.abrirModal(
            'Sucesso',
            'Anotação marcada como lida com sucesso!'
          );
        },

        error: (err: unknown) => {

          if (!this.contextoAindaValido(contexto)) return;

          this.abrirModal(
            'Erro',
            extractErrorMessage(err, 'Não foi possível marcar a anotação como lida.'),
          );
        },

      });
  }

  /**
   * Verifica se o contexto capturado antes da escrita ainda é o atual
   * (mesmo aluno e mesma nota, ainda na etapa de lista). Usado apenas para
   * efeitos de apresentação (modal de feedback) — nunca para os dados.
   */
  private contextoAindaValido(contexto: { alunoId: number; notaId: number }): boolean {
    const aluno = this.alunoSelecionado();
    const nota = this.anotacaoSelecionada();
    return (
      aluno?.id === contexto.alunoId &&
      nota?.id === contexto.notaId &&
      this.etapa() === 'lista'
    );
  }

  abrirModal(titulo: string, mensagem: string): void {
    this.statusModal?.open(titulo, mensagem);
  }
}
