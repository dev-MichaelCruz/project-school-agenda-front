import { api_service } from './base-url';

const apiPrefix = api_service.replace(/\/+$/, '');
const apiOrigin = new URL(apiPrefix).origin;
const apiPath = new URL(apiPrefix).pathname.replace(/\/+$/, '') + '/';

/**
 * Verifica se uma URL pertence à API do app: mesma origem e caminho dentro
 * do prefixo da API (com limite de segmento, evitando que
 * "https://host/api-extra" ou "https://host/apifake" casem por prefixo).
 */
export function isApiUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url, window.location.origin);
  } catch {
    return false;
  }

  return parsed.origin === apiOrigin && parsed.pathname.startsWith(apiPath);
}