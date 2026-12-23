import { clearSession, currentSessionToken, loadSession, saveSession } from './session-storage';
import { roleEnum } from '../types/role';

describe('session-storage', () => {
  afterEach(() => clearSession());

  it('salva e recupera a sessão', () => {
    saveSession({ token: 'tok-123', role: roleEnum.TEACHER });
    expect(loadSession()).toEqual({ token: 'tok-123', role: roleEnum.TEACHER });
    expect(currentSessionToken()).toBe('tok-123');
  });

  it('retorna null sem sessão salva', () => {
    expect(loadSession()).toBeNull();
    expect(currentSessionToken()).toBeNull();
  });

  const invalidTokens: [string, string][] = [
    ['token vazio', ''],
    ['token só com espaços', '   '],
  ];
  for (const [label, token] of invalidTokens) {
    it(`rejeita sessão persistida com ${label}`, () => {
      // Gravado diretamente no storage, simulando dado corrompido/legado.
      sessionStorage.setItem('session', JSON.stringify({ token, role: roleEnum.TEACHER }));

      expect(loadSession()).toBeNull();
      expect(currentSessionToken()).toBeNull();
    });
  }

  it('rejeita sessão persistida com role inválida', () => {
    sessionStorage.setItem('session', JSON.stringify({ token: 'tok', role: 'ADMIN' }));

    expect(loadSession()).toBeNull();
  });

  it('descarta JSON corrompido', () => {
    sessionStorage.setItem('session', '{invalido');

    expect(loadSession()).toBeNull();
  });
});