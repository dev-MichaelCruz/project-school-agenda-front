import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

import { CadastrarFamilia } from './cadastrar-familia';

describe('CadastrarFamilia', () => {
  let component: CadastrarFamilia;
  let fixture: ComponentFixture<CadastrarFamilia>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CadastrarFamilia],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(CadastrarFamilia);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
