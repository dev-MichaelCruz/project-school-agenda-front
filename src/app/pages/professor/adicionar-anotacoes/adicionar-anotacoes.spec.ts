import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

import { AdicionarAnotacoes } from './adicionar-anotacoes';

describe('AdicionarAnotacoes', () => {
  let component: AdicionarAnotacoes;
  let fixture: ComponentFixture<AdicionarAnotacoes>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdicionarAnotacoes],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(AdicionarAnotacoes);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
