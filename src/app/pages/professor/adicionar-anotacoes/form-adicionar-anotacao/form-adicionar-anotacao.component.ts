import {
  Component,
  input,
  output,
  signal,
  inject,
  ViewChild,
  ElementRef,
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { AccessibleControl } from '../../../../directives/accessible-control';
import { AccessibleForm } from '../../../../directives/accessible-form';

import {
  ReactiveFormsModule,
  FormBuilder,
  Validators,
  FormGroupDirective,
} from '@angular/forms';

/** Dados emitidos pelo formulário de nova anotação. */
export interface AnotacaoFormData {
  texto: string;
  privado: boolean;
  imagem: File | null;
}

@Component({
  selector: 'app-form-adicionar-anotacao',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, AccessibleControl, AccessibleForm],
  templateUrl: './form-adicionar-anotacao.component.html',
  styleUrl: './form-adicionar-anotacao.component.scss'
})
export class FormAdicionarAnotacaoComponent {

  titulo = input('Adicionar anotação');

  mostrarPrivado = input(true);

  /** Bloqueia envios duplicados enquanto o salvamento está pendente. */
  enviando = input(false);

  salvar = output<AnotacaoFormData>();

  voltar = output<void>();

  private readonly fb = inject(FormBuilder);

  imagemSelecionada = signal<File | null>(null);
  nomeImagem = signal('');

  @ViewChild(FormGroupDirective) private formDirective?: FormGroupDirective;
  @ViewChild('fileInput') private fileInput?: ElementRef<HTMLInputElement>;

  form = this.fb.nonNullable.group({
    texto: ['', Validators.required],
    privado: [false],
  });

  abrirSeletor(input: HTMLInputElement): void {
    input.click();
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;

    if (!input.files?.length) return;

    const file = input.files[0];

    this.imagemSelecionada.set(file);
    this.nomeImagem.set(file.name);
  }

  enviar(): void {
    if (this.form.invalid || this.enviando()) {
      this.form.markAllAsTouched();
      return;
    }

    const { texto, privado } = this.form.getRawValue();

    this.salvar.emit({
      texto,
      privado: this.mostrarPrivado() ? privado : false,
      imagem: this.imagemSelecionada(),
    });
  }

  limpar(): void {
    this.formDirective?.resetForm({ texto: '', privado: false });

    this.imagemSelecionada.set(null);
    this.nomeImagem.set('');

    if (this.fileInput) {
      this.fileInput.nativeElement.value = '';
    }
  }
}
