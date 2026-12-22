import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';

import { AnotacoesViewComponent } from './anotacoes-view.component';
import { roleEnum } from '../../../../types/role';

describe('AnotacoesViewComponent', () => {
  let component: AnotacoesViewComponent;
  let fixture: ComponentFixture<AnotacoesViewComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AnotacoesViewComponent],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();

    fixture = TestBed.createComponent(AnotacoesViewComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('data', '22/12/2026');
    fixture.componentRef.setInput('texto', 'Nota de comportamento');
    fixture.componentRef.setInput('autor', 'Professor Carlos');
    fixture.componentRef.setInput('autorRole', roleEnum.TEACHER);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('deve renderizar data, texto e autor', () => {
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('22/12/2026');
    expect(text).toContain('Nota de comportamento');
    expect(text).toContain('Professor Carlos');
  });

  it('deve emitir cancelar', () => {
    const spy = jasmine.createSpy('cancelar');
    component.cancelar.subscribe(spy);

    component.cancelar.emit();

    expect(spy).toHaveBeenCalled();
  });

  it('deve emitir marcarComoLida', () => {
    const spy = jasmine.createSpy('marcarComoLida');
    component.marcarComoLida.subscribe(spy);

    component.marcarComoLida.emit();

    expect(spy).toHaveBeenCalled();
  });

  it('deve esconder o botão de marcar como lida quando a anotação já foi lida', async () => {
    fixture.componentRef.setInput('lida', true);
    await fixture.whenStable();
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector('.btn-lida') as HTMLButtonElement;
    expect(button).toBeNull();
  });

  it('deve exibir o botão de marcar como lida quando permitido', async () => {
    fixture.componentRef.setInput('lida', false);
    fixture.componentRef.setInput('mostrarBotaoLida', true);
    await fixture.whenStable();
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector('.btn-lida') as HTMLButtonElement;
    expect(button).toBeTruthy();
  });

  it('deve renderizar as imagens anexadas', async () => {
    fixture.componentRef.setInput('imagens', ['https://exemplo.com/foto.png']);
    await fixture.whenStable();
    fixture.detectChanges();

    const img = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    expect(img).toBeTruthy();
    expect(img.src).toBe('https://exemplo.com/foto.png');
  });
});