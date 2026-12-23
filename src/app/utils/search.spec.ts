import { matchesSearch } from './search';

describe('matchesSearch', () => {
  it('should match plain substrings', () => {
    expect(matchesSearch('João Silva', 'silva')).toBeTrue();
    expect(matchesSearch('João Silva', 'rocha')).toBeFalse();
  });

  it('should ignore accents', () => {
    expect(matchesSearch('Anotação', 'anotacao')).toBeTrue();
    expect(matchesSearch('Ação', 'acao')).toBeTrue();
  });

  it('should be case-insensitive in pt-BR', () => {
    expect(matchesSearch('Maria', 'MARIA')).toBeTrue();
    expect(matchesSearch('Maria', 'maria')).toBeTrue();
  });

  it('should trim the query before matching', () => {
    expect(matchesSearch('João Silva', '  silva  ')).toBeTrue();
  });

  it('should match empty query', () => {
    expect(matchesSearch('qualquer coisa', '')).toBeTrue();
    expect(matchesSearch('', '   ')).toBeTrue();
  });

  it('should handle pt-BR specific casing (I -> ı)', () => {
    expect(matchesSearch('Igor', 'igor')).toBeTrue();
  });
});