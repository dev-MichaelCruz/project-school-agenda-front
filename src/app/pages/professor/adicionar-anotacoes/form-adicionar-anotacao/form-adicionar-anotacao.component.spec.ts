import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';

import { FormAdicionarAnotacaoComponent } from './form-adicionar-anotacao.component';

describe('FormAdicionarAnotacaoComponent', () => {
  let component: FormAdicionarAnotacaoComponent;
  let fixture: ComponentFixture<FormAdicionarAnotacaoComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FormAdicionarAnotacaoComponent],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(FormAdicionarAnotacaoComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
