/**
 * Utilitários centralizados para extração e normalização de erros HTTP,
 * eliminando a duplicação de lógica `extractErrorMessage` espalhada pelas
 * páginas do app.
 */

import { HttpErrorResponse } from '@angular/common/http';

/** Shapes possíveis do corpo de erro da API. */
export type ErrorBody = string | Record<string, unknown> | null | undefined;

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Type guard de objeto plano: valor não-null que não é array nem função.
 * Arrays e funções não carregam campos de mensagem confiáveis e, portanto,
 * caem no fallback — sem nenhum cast no caminho.
 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    typeof value !== 'function'
  );
}

/** Extrai uma mensagem legível do corpo de um erro HTTP. */
function messageFromBody(body: ErrorBody): string | null {
  if (isNonEmptyString(body)) {
    return body;
  }

  if (isPlainObject(body)) {
    const message = body['message'];
    const error = body['error'];
    const errors = body['errors'];

    if (isNonEmptyString(message)) {
      return message;
    }
    if (isNonEmptyString(error)) {
      return error;
    }
    if (Array.isArray(errors)) {
      const joined = errors.filter(isNonEmptyString).join(', ');
      if (joined) return joined;
    }
  }

  return null;
}

/**
 * Extrai uma mensagem de erro de forma tolerante. Contratos aceitos:
 *
 * - `HttpErrorResponse` → usa o próprio corpo (`error`);
 * - objeto plano com campo `error` → usa esse campo (ex.: `{ error: { message } }`);
 * - `Error` nativo com mensagem específica → usa `error.message`;
 * - **string não vazia** → usada diretamente como mensagem;
 * - qualquer outro valor (null, números, arrays, objetos sem campos
 *   conhecidos) → `fallback`.
 */
export function extractErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof HttpErrorResponse) {
    return messageFromBody((error.error as unknown) as ErrorBody) ?? fallback;
  }

  if (isPlainObject(error) && 'error' in error) {
    return messageFromBody(error['error'] as ErrorBody) ?? fallback;
  }

  // `Error` nativo: só aproveita quando a mensagem é específica
  // (descarta o genérico "Network Error" do navegador, que polui a UI).
  if (
    error instanceof Error &&
    isNonEmptyString(error.message) &&
    error.message !== 'Network Error'
  ) {
    return error.message;
  }

  if (isNonEmptyString(error)) {
    return error;
  }

  return fallback;
}