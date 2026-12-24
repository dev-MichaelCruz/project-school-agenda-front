/**
 * Utilitários centralizados para extração e normalização de erros HTTP,
 * eliminando a duplicação de lógica `extractErrorMessage` espalhada pelas
 * páginas do app.
 */

/** Shapes possíveis do corpo de erro da API. */
export type ErrorBody = string | Record<string, unknown> | null | undefined;

/** Extrai uma mensagem legível do corpo de um erro HTTP. */
function messageFromBody(body: ErrorBody): string | null {
  if (typeof body === 'string' && body.trim().length > 0) {
    return body;
  }

  if (typeof body === 'object' && body !== null) {
    const message = body['message'];
    const error = body['error'];
    const errors = body['errors'];

    if (typeof message === 'string' && message.trim().length > 0) {
      return message;
    }
    if (typeof error === 'string' && error.trim().length > 0) {
      return error;
    }
    if (Array.isArray(errors)) {
      const joined = errors
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .join(', ');
      if (joined) return joined;
    }
  }

  return null;
}

/**
 * Extrai uma mensagem de erro de forma tolerante: aceita HttpErrorResponse,
 * objetos com `error`, e strings. Usa `fallback` quando nada for encontrado.
 */
export function extractErrorMessage(error: unknown, fallback: string): string {
  const body = (error as { error?: unknown } | null)?.error as ErrorBody;
  return messageFromBody(body) ?? fallback;
}