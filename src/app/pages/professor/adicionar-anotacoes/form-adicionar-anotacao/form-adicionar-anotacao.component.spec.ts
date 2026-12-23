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

    fixture = TestBed.createComponent(FormAdicionarAnotacaoComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('deve iniciar com o formulário inválido quando vazio', () => {
    expect(component.form.get('texto')?.invalid).toBe(true);
    expect(component.form.get('privado')?.value).toBe(false);
  });

  it('não deve emitir salvar quando o texto estiver vazio', () => {
    const spy = jasmine.createSpy('salvar');
    component.salvar.subscribe(spy);

    component.enviar();

    expect(spy).not.toHaveBeenCalled();
  });

  it('deve emitir o texto quando o formulário for válido', () => {
    const spy = jasmine.createSpy('salvar');
    component.salvar.subscribe(spy);

    component.form.patchValue({ texto: 'Nota de teste', privado: false });
    component.enviar();

    expect(spy).toHaveBeenCalledWith(
      jasmine.objectContaining({ texto: 'Nota de teste', privado: false, imagem: null })
    );
  });

  it('deve ignorar a opção privado quando mostrarPrivado for false', () => {
    const spy = jasmine.createSpy('salvar');
    fixture.componentRef.setInput('mostrarPrivado', false);
    component.salvar.subscribe(spy);

    component.form.patchValue({ texto: 'Nota', privado: true });
    component.enviar();

    expect(spy).toHaveBeenCalledWith(jasmine.objectContaining({ privado: false }));
  });

  it('deve registrar a imagem selecionada', () => {
    const file = new File(['conteudo'], 'foto.png', { type: 'image/png' });
    const event = { target: { files: [file] } } as unknown as Event;

    component.onFileSelected(event);

    expect(component.imagemSelecionada()).toBe(file);
    expect(component.nomeImagem()).toBe('foto.png');
  });

  it('não deve registrar imagem quando a seleção for cancelada', () => {
    const event = { target: { files: [] } } as unknown as Event;

    component.onFileSelected(event);

    expect(component.imagemSelecionada()).toBeNull();
  });

  it('deve abrir o seletor de arquivos ao chamar abrirSeletor', () => {
    const input = document.createElement('input');
    input.type = 'file';
    const clickSpy = spyOn(input, 'click');

    component.abrirSeletor(input);

    expect(clickSpy).toHaveBeenCalled();
  });

  it('deve limpar formulário, imagem e nome da imagem', () => {
    const file = new File(['conteudo'], 'foto.png', { type: 'image/png' });
    component.imagemSelecionada.set(file);
    component.nomeImagem.set('foto.png');
    component.form.patchValue({ texto: 'Nota', privado: true });

    component.limpar();

    expect(component.imagemSelecionada()).toBeNull();
    expect(component.nomeImagem()).toBe('');
    expect(component.form.get('texto')?.value).toBe('');
    expect(component.form.get('privado')?.value).toBe(false);
  });
});