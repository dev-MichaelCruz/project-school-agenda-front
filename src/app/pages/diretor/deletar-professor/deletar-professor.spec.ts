import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

import { DeletarProfessor } from './deletar-professor';

describe('DeletarProfessor', () => {
  let component: DeletarProfessor;
  let fixture: ComponentFixture<DeletarProfessor>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DeletarProfessor],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(DeletarProfessor);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
