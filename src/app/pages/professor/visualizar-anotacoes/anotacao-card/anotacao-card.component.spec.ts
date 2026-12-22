import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';

import { AnotacaoCardComponent } from './anotacao-card.component';
import { roleEnum } from '../../../../types/role';

describe('AnotacaoCardComponent', () => {
  let component: AnotacaoCardComponent;
  let fixture: ComponentFixture<AnotacaoCardComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AnotacaoCardComponent],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();

    fixture = TestBed.createComponent(AnotacaoCardComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('data', '22/12/2026');
    fixture.componentRef.setInput('role', roleEnum.TEACHER);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('deve emitir abrir ao clicar no card', () => {
    const spy = jasmine.createSpy('abrir');
    component.abrir.subscribe(spy);

    component.onClick();

    expect(spy).toHaveBeenCalled();
  });

  it('deve renderizar os dados da anotação', () => {
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('22/12/2026');
  });

  it('deve marcar o card como selecionado', async () => {
    fixture.componentRef.setInput('selecionada', true);
    await fixture.whenStable();
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector('button') as HTMLElement;
    expect(button.classList).toContain('selecionada');
  });

  it('deve expor ícone de privado quando professor e anotação não visível para tutores', async () => {
    fixture.componentRef.setInput('visivelTutores', false);
    fixture.componentRef.setInput('role', roleEnum.TEACHER);
    await fixture.whenStable();
    fixture.detectChanges();

    const icon = fixture.nativeElement.querySelector('.icone-privado');
    expect(icon).toBeTruthy();
  });
});