import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

import { DeletarFamilia } from './deletar-familia';

describe('DeletarFamilia', () => {
  let component: DeletarFamilia;
  let fixture: ComponentFixture<DeletarFamilia>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DeletarFamilia],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(DeletarFamilia);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
