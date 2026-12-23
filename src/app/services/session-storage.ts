import { Role, roleEnum } from '../types/role';

/**
 * Fonte única de verdade para persistência da sessão (token + role).
 * A sessão só existe quando token e role são ambos válidos; role sozinha
 * nunca autentica o usuário.
 */
export interface Session {
  readonly token: string;
  readonly role: Role;
}

const SESSION_STORAGE_KEY = 'session';

export function saveSession(session: Session): void {
  sessionStorage.setItem(
    SESSION_STORAGE_KEY,
    JSON.stringify({ token: session.token, role: session.role }),
  );
}

export function loadSession(): Session | null {
  const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<Session>;
    if (typeof parsed.token !== 'string' || parsed.token.trim().length === 0) return null;
    if (!isRole(parsed.role)) return null;
    return { token: parsed.token, role: parsed.role };
  } catch {
    clearSession();
    return null;
  }
}

export function clearSession(): void {
  sessionStorage.removeItem(SESSION_STORAGE_KEY);
}

/**
 * Identifica a sessão atual por token. Usado para descartar respostas HTTP
 * (e 401s) pertencentes a sessões anteriores.
 */
export function currentSessionToken(): string | null {
  return loadSession()?.token ?? null;
}

function isRole(value: unknown): value is Role {
  return (
    value === roleEnum.DIRECTOR ||
    value === roleEnum.TEACHER ||
    value === roleEnum.RESPONSIBLE
  );
}