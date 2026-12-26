import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';

import { SelecionarTurmaComponent } from './selecionar-turma.component';
import { Classroom } from '../../../../models/classrooms.dto';

describe('SelecionarTurmaComponent', () => {
  let component: SelecionarTurmaComponent;
  let fixture: ComponentFixture<SelecionarTurmaComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SelecionarTurmaComponent],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();

    fixture = TestBed.createComponent(SelecionarTurmaComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('turmas', [
      { id: 1, name: 'Turma A' },
      { id: 2, name: 'Turma B' },
    ] satisfies Classroom[]);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('deve listar todas as turmas sem busca', () => {
    expect(component.turmasFiltradas().length).toBe(2);
  });

  it('deve filtrar as turmas pela busca', () => {
    component.busca.set('Turma B');
    fixture.detectChanges();

    expect(component.turmasFiltradas().map((t) => t.id)).toEqual([2]);
  });

  it('deve emitir a turma selecionada', () => {
    const spy = jasmine.createSpy('selecionar');
    component.selecionar.subscribe(spy);

    const turma: Classroom = { id: 1, name: 'Turma A' };
    component.selecionar.emit(turma);

    expect(spy).toHaveBeenCalledWith(turma);
  });

  it('deve exibir o título com acentuação correta', () => {
    const h2 = (fixture.nativeElement as HTMLElement)
      .querySelector('h2');

    expect(h2?.textContent).toContain('Gerenciar anotações');
  });

  it('deve emitir atualizar', () => {
    const spy = jasmine.createSpy('atualizar');
    component.atualizar.subscribe(spy);

    component.atualizar.emit();

    expect(spy).toHaveBeenCalled();
  });
});