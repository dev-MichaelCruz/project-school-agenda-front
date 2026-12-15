import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

import { GerenciarTurmas } from './gerenciar-turmas';

describe('GerenciarTurmas', () => {
  let component: GerenciarTurmas;
  let fixture: ComponentFixture<GerenciarTurmas>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GerenciarTurmas],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(GerenciarTurmas);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
