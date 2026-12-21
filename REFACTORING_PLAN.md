# Plano de Ação: Refatoração de Pages

## Visão Geral
Este plano descreve como refatorar os arquivos em `src/app/pages` para seguir o padrão arquitetural estabelecido em `src/app/services`.

## Padrões Identificados nos Services

Os services existentes seguem um padrão consistente:

1. **Injeção de Dependências com `inject()`**: Usam `inject(HttpClient)` ao invés de construtor
2. **Signals para Estado Compartilhado**: Estado reativo com `signal<T>()` e `asReadonly()`
3. **Transformação DTO → Model**: Métodos privados `to*()` para conversão
4. **Observables com RxJS**: `map`, `tap`, `throwIfEmpty` para pipelines
5. **Tipos Fortes**: Interfaces DTO e models bem definidos
6. **Base URL Centralizada**: Importam `api_service` de `base-url.ts`
7. **providedIn: 'root'**: Services singleton
8. **Comments em Português**: Documentação de métodos em português

## Padrões Atuais em Pages (A Verificar)

Precisamos inspecionar os arquivos em pages para identificar o padrão atual. Vou verificar alguns arquivos de exemplo.

## Plano de Refatoração

### Fase 1: Análise e Mapeamento

- [ ] Inspecionar todos os arquivos em `pages/diretor`, `pages/professor`, `pages/responsavel`
- [ ] Identificar padrões inconsistentes (construtor vs inject(), estado local vs signals, etc.)
- [ ] Mapear dependências entre pages e services
- [ ] Documentar anti-padrões encontrados

### Fase 2: Refatoração por Módulo

#### 2.1 Pages do Diretor (`pages/diretor`)

**Arquivos a refatorar:**
- `cadastrar-familia/cadastrar-familia.ts` (187 linhas - já identificado)
- `cadastrar-professor/`
- `deletar-familia/`
- `deletar-professor/`
- `gerenciar-turmas/`
- `data-loading.spec.ts`

**Ações:**
- [ ] Migrar para injeção via `inject()` se estiver usando construtor
- [ ] Implementar signals para estado compartilhado se aplicável
- [ ] Centralizar transformações DTO → Model
- [ ] Adicionar tipos fortes se necessário
- [ ] Adicionar documentação em português
- [ ] Criar specs se não existirem

#### 2.2 Pages do Professor (`pages/professor`)

**Arquivos a refatorar:**
- `adicionar-anotacoes/`
- `visualizar-anotacoes/`

**Ações:**
- [ ] Aplicar padrão de signals para estado
- [ ] Usar `NotesService` existente
- [ ] Transformar respostas com métodos `to*()`
- [ ] Adicionar specs

#### 2.3 Pages do Responsável (`pages/responsavel`)

**Arquivos a refatorar:**
- `enviar-anotacoes/`
- `visualizar-anotacoes/`

**Ações:**
- [ ] Aplicar padrão de signals para estado
- [ ] Usar `NotesService` e `StudentsService` existentes
- [ ] Implementar transformações DTO → Model
- [ ] Adicionar specs

### Fase 3: Consistência e Qualidade

- [ ] Criar barrel exports (index.ts) se necessário
- [ ] Validar que todos os services estão sendo usados corretamente
- [ ] Executar testes existentes
- [ ] Criar testes para novos comportamentos
- [ ] Lint e format consistency check

## Critérios de Aceite

1. ✅ Todos os componentes usam `inject()` ao invés de construtor
2. ✅ Estado compartilhado usa signals quando aplicável
3. ✅ Transformações DTO → Model estão centralizadas
4. ✅ Tipos fortes em todas as comunicações
5. ✅ Documentation em português presente
6. ✅ Testes passando
7. ✅ Sem erros de lint

## Exemplo de Refatoração (Baseado em cadastrar-familia.ts)

Antes (padrão antigo esperado):
```typescript
export class CadastrarFamilia {
  private families: Family[] = [];
  
  constructor(private familyService: FamilyService) {}
  
  ngOnInit() {
    this.familyService.list().subscribe(families => {
      this.families = families;
    });
  }
}
```

Depois (padrão novo):
```typescript
export class CadastrarFamilia {
  private readonly familyService = inject(FamilyService);
  
  readonly families = this.familyService.families;
  readonly familiesLoaded = this.familyService.familiesLoaded;
  
  // ... usar signals para estado
}
```

## Recursos Necessários

- Acesso aos arquivos em `pages/`
- Conhecimento dos models em `src/app/models/`
- Execução de testes: `npm test`
- Linter: `npm run lint`

## Estimativa de Esforço

- **Fase 1**: 2-3 horas (análise)
- **Fase 2**: 6-8 horas (refatoração por módulo)
- **Fase 3**: 2-3 horas (qualidade e testes)
- **Total**: 10-14 horas

## Riscos e Mitigações

1. **Risco**: Quebra de funcionalidade existente
   - **Mitigação**: Executar testes após cada refatoração

2. **Risco**: Regressão em componentes que compartilham estado
   - **Mitigação**: Implementar signals de forma consistente

3. **Risco**: Performance degradation
   - **Mitigação**: Medir com signals antes/depois

## Próximos Passos

1. Revisar este plano com o time
2. Priorizar qual módulo refatorar primeiro
3. Criar branches por módulo se working em paralelo
4. Executar refatoração em iterações curtas com validação
