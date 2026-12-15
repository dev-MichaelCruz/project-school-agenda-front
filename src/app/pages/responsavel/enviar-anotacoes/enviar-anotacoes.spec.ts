import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';

import { EnviarAnotacoes } from './enviar-anotacoes';

describe('EnviarAnotacoes', () => {
  let component: EnviarAnotacoes;
  let fixture: ComponentFixture<EnviarAnotacoes>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EnviarAnotacoes],
      providers: [provideZonelessChangeDetection()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(EnviarAnotacoes);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
