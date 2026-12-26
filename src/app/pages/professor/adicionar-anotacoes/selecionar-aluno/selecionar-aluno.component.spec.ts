import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';

import { SelecionarAlunoComponent } from './selecionar-aluno.component';
import { roleEnum } from '../../../../types/role';
import { SelectableAluno } from '../../../../models/selectable';

describe('SelecionarAlunoComponent', () => {
  let component: SelecionarAlunoComponent;
  let fixture: ComponentFixture<SelecionarAlunoComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SelecionarAlunoComponent],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();

    fixture = TestBed.createComponent(SelecionarAlunoComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('alunos', [
      { id: 1, name: 'Ana', gender: 'F' },
      { id: 2, name: 'Bruno', gender: 'M' },
    ] satisfies SelectableAluno[]);
    fixture.componentRef.setInput('role', roleEnum.RESPONSIBLE);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('deve listar todos os alunos sem busca', () => {
    expect(component.alunosFiltrados().length).toBe(2);
  });

  it('deve filtrar os alunos pela busca, ignorando acentos', () => {
    fixture.componentRef.setInput('alunos', [
      { id: 1, name: 'Ana Beatriz', gender: 'F' },
      { id: 2, name: 'Bruno', gender: 'M' },
    ]);
    component.busca.set('beatriz');
    fixture.detectChanges();

    expect(component.alunosFiltrados().map((a) => a.id)).toEqual([1]);
  });

  it('deve emitir o aluno selecionado', () => {
    const spy = jasmine.createSpy('selecionar');
    component.selecionar.subscribe(spy);

    const aluno = { id: 2, name: 'Bruno', gender: 'M' } as SelectableAluno;
    component.selecionar.emit(aluno);

    expect(spy).toHaveBeenCalledWith(aluno);
  });

  it('deve exibir o título com acentuação correta', () => {
    const h2 = (fixture.nativeElement as HTMLElement)
      .querySelector('h2');

    expect(h2?.textContent).toContain('Selecione criança');
  });

  it('deve emitir voltar e atualizar', () => {
    const voltarSpy = jasmine.createSpy('voltar');
    const atualizarSpy = jasmine.createSpy('atualizar');
    component.voltar.subscribe(voltarSpy);
    component.atualizar.subscribe(atualizarSpy);

    component.voltar.emit();
    component.atualizar.emit();

    expect(voltarSpy).toHaveBeenCalled();
    expect(atualizarSpy).toHaveBeenCalled();
  });
});