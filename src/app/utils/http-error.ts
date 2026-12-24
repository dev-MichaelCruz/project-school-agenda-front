/**
 * Utilitários centralizados para extração e normalização de erros HTTP,
 * eliminando a duplicação de lógica `extractErrorMessage` espalhada pelas
 * páginas do app.
 */

import { HttpErrorResponse } from '@angular/common/http';

/** Shapes possíveis do corpo de erro da API. */
export type ErrorBody = string | Record<string, unknown> | null | undefined;

/** Verifica se um valor é um corpo de erro aceitável (string ou objeto plano). */
function isSupportedBody(value: unknown): value is ErrorBody {
  return isNonEmptyString(value) || isPlainObject(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Type guard de objeto plano: valor não-null que não é array nem função.
 * Arrays e funções não carregam campos de mensagem confiáveis e, portanto,
 * caem no fallback — sem nenhum cast no caminho.
 */
/**
 * Type guard de objeto plano: valor não-null que não é array, função nem
 * instância de `Error` (instâncias de Error têm `message` próprio, mas o
 * contrato de `messageFromBody` só vale para CORPOS de erro — o tratamento
 * de `Error` nativo é feito à parte, preservando a mensagem genérica
 * "Network Error" no fallback).
 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    typeof value !== 'function' &&
    !(value instanceof Error)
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
 * - objeto plano com `message`, `errors` ou `error` → mensagem legível
 *   (ex.: `{ message: 'Falha' }` → 'Falha'; `{ errors: ['A', 'B'] }` → 'A, B');
 * - `Error` nativo com mensagem específica → usa `error.message`;
 * - **string não vazia** → usada diretamente como mensagem;
 * - qualquer outro valor (null, números, arrays, objetos sem campos
 *   conhecidos) → `fallback`.
 */
export function extractErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof HttpErrorResponse) {
    const body = error.error;
    return isSupportedBody(body) ? messageFromBody(body) ?? fallback : fallback;
  }

  if (isPlainObject(error)) {
    if ('error' in error) {
      const nested = error['error'];
      if (isSupportedBody(nested)) {
        return messageFromBody(nested) ?? fallback;
      }
    }
    // Objeto plano direto com message/errors no nível raiz.
    return messageFromBody(error) ?? fallback;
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