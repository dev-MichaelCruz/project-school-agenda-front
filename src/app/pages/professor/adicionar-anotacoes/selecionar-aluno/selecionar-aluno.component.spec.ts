import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';

import { SelecionarAlunoComponent } from './selecionar-aluno.component';

describe('SelecionarAlunoComponent', () => {
  let component: SelecionarAlunoComponent;
  let fixture: ComponentFixture<SelecionarAlunoComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SelecionarAlunoComponent],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(SelecionarAlunoComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
