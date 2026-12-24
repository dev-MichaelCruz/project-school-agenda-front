import { HttpErrorResponse } from '@angular/common/http';

import { extractErrorMessage } from './http-error';

describe('extractErrorMessage', () => {
  const fallback = 'Erro inesperado';

  function httpError(body: unknown, status = 400): HttpErrorResponse {
    return new HttpErrorResponse({ error: body, status, statusText: 'Error' });
  }

  it('usa o fallback quando o erro é null', () => {
    expect(extractErrorMessage(null, fallback)).toBe(fallback);
  });

  it('usa o fallback quando o erro é undefined', () => {
    expect(extractErrorMessage(undefined, fallback)).toBe(fallback);
  });

  it('usa o fallback quando o corpo é null', () => {
    expect(extractErrorMessage(httpError(null), fallback)).toBe(fallback);
  });

  it('usa o fallback quando o corpo é string vazia', () => {
    expect(extractErrorMessage(httpError(''), fallback)).toBe(fallback);
  });

  it('usa o fallback quando o corpo é string com apenas espaços', () => {
    expect(extractErrorMessage(httpError('   '), fallback)).toBe(fallback);
  });

  it('retorna a mensagem do campo message', () => {
    const error = httpError({ message: 'Turma não encontrada' }, 404);
    expect(extractErrorMessage(error, fallback)).toBe('Turma não encontrada');
  });

  it('retorna a mensagem do campo error quando message está ausente', () => {
    const error = httpError({ error: 'Acesso negado' }, 403);
    expect(extractErrorMessage(error, fallback)).toBe('Acesso negado');
  });

  it('prefere message sobre error', () => {
    const error = httpError({ message: 'Primária', error: 'Secundária' });
    expect(extractErrorMessage(error, fallback)).toBe('Primária');
  });

  it('usa o campo errors (array) quando message/error ausentes', () => {
    const error = httpError({ errors: ['Nome inválido', 'Email inválido'] });
    expect(extractErrorMessage(error, fallback)).toBe('Nome inválido, Email inválido');
  });

  it('filtra entradas não-string e vazias no array errors', () => {
    const error = httpError({ errors: ['', '   ', 42, 'Válido'] });
    expect(extractErrorMessage(error, fallback)).toBe('Válido');
  });

  it('usa o fallback quando errors é array vazio', () => {
    expect(extractErrorMessage(httpError({ errors: [] }), fallback)).toBe(fallback);
  });

  it('usa o fallback para corpo objeto sem campos conhecidos', () => {
    expect(extractErrorMessage(httpError({ code: 500 }), fallback)).toBe(fallback);
  });

  it('retorna corpo string simples', () => {
    const error = httpError('Internal Server Error', 500);
    expect(extractErrorMessage(error, fallback)).toBe('Internal Server Error');
  });

  it('aceita objetos planos com error (fora de HttpErrorResponse)', () => {
    expect(extractErrorMessage({ error: { message: 'Falha' } }, fallback)).toBe('Falha');
  });

  it('aceita objeto plano raiz com campo message', () => {
    expect(extractErrorMessage({ message: 'Falha' }, fallback)).toBe('Falha');
  });

  it('aceita objeto plano raiz com array errors', () => {
    expect(extractErrorMessage({ errors: ['A', 'B'] }, fallback)).toBe('A, B');
  });

  it('usa o fallback para objeto plano raiz sem campos conhecidos', () => {
    expect(extractErrorMessage({ code: 500 }, fallback)).toBe(fallback);
  });

  it('usa o fallback quando error aninhado não é um corpo suportado', () => {
    expect(extractErrorMessage({ error: 42 }, fallback)).toBe(fallback);
    expect(extractErrorMessage({ error: [] }, fallback)).toBe(fallback);
  });

  it('aceita string direta não vazia como mensagem (contrato documentado)', () => {
    expect(extractErrorMessage('Falha de validação', fallback)).toBe('Falha de validação');
  });

  it('usa o fallback para string vazia ou com apenas espaços', () => {
    expect(extractErrorMessage('', fallback)).toBe(fallback);
    expect(extractErrorMessage('   ', fallback)).toBe(fallback);
  });

  it('usa o fallback para Error nativo genérico (Network Error)', () => {
    // Contrato documentado: a mensagem genérica do navegador ("Network Error")
    // polui a UI e é descartada; apenas mensagens específicas de Error passam.
    expect(extractErrorMessage(new Error('Network Error'), fallback)).toBe(fallback);
  });

  it('usa a mensagem de Error nativo específico', () => {
    expect(extractErrorMessage(new Error('Sessão expirada'), fallback)).toBe('Sessão expirada');
  });

  it('usa o fallback para valores desconhecidos (number, array, boolean)', () => {
    expect(extractErrorMessage(42, fallback)).toBe(fallback);
    expect(extractErrorMessage([1, 2], fallback)).toBe(fallback);
    expect(extractErrorMessage(true, fallback)).toBe(fallback);
  });

  it('message em branco não conta como mensagem', () => {
    const error = httpError({ message: '  ', error: 'Real' });
    expect(extractErrorMessage(error, fallback)).toBe('Real');
  });
});