import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';

import { SelecionarTurmaComponent } from './selecionar-turma.component';

describe('SelecionarTurmaComponent', () => {
  let component: SelecionarTurmaComponent;
  let fixture: ComponentFixture<SelecionarTurmaComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SelecionarTurmaComponent],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(SelecionarTurmaComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
