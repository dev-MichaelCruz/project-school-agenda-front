import { Observable } from 'rxjs';
import { filter } from 'rxjs/operators';
import { currentSessionToken } from './session-storage';

/**
 * Garante que a resposta de uma requisição só seja aplicada ao estado
 * quando a sessão de origem ainda for a sessão atual. Respostas que
 * chegam após logout ou troca de usuário são descartadas.
 */
export function discardIfStaleSession<T>(
  originToken: string | null,
): (source: Observable<T>) => Observable<T> {
  return (source) =>
    source.pipe(
      filter(() => {
        // Sem token de origem: requisição anônima (ex.: login) — nunca obsoleta.
        if (originToken === null) return true;
        return currentSessionToken() === originToken;
      }),
    );
}