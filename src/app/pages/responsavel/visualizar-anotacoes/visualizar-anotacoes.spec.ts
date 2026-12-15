import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';

import { VisualizarAnotacoes } from './visualizar-anotacoes';

describe('VisualizarAnotacoes', () => {
  let component: VisualizarAnotacoes;
  let fixture: ComponentFixture<VisualizarAnotacoes>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [VisualizarAnotacoes],
      providers: [provideZonelessChangeDetection()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(VisualizarAnotacoes);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
