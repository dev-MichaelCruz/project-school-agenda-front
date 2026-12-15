import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

import { CadastrarProfessor } from './cadastrar-professor';

describe('CadastrarProfessor', () => {
  let component: CadastrarProfessor;
  let fixture: ComponentFixture<CadastrarProfessor>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CadastrarProfessor],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(CadastrarProfessor);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
