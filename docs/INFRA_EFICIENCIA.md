# Infraestrutura VendeWeb — eficiência e manutenção

## Objetivo e limites

A plataforma usa Supabase/Postgres compartilhado historicamente com FloriWeb e Cloudflare Workers (`foodweb`). Preservar namespace `food_*`, buckets, URLs, contratos RPC e isolamento por loja. Não renomear estruturas por marca; uma tabela vazia ou índice com zero scans não prova que foi abandonado. O projeto Supabase e a configuração do Worker são fontes de verdade operacionais; o GitHub deve ter migrations e testes correspondentes. Não altere tabelas legadas de outro produto por semelhança de nomes.

## Primeira manutenção

- Migration `20261209130814_food_infra_dashboard_and_access_indexes.sql`: caminho rápido para o fuso padrão São Paulo, mantendo a validação original dos demais fusos; a alteração cirúrgica conserva a versão instalada dos indicadores e seus privilégios. Índices não únicos para imagens por produto/ordem, zonas de entrega por loja, associação de usuário/loja, itens por produto e auditoria por loja/data.
- `vite.config.ts`: saídas geradas e fingerprinted ficam em `/assets/build/`; URLs estáveis do diretório público não mudam. Somente os artefatos de build recebem cache HTTP imutável. A pasta `public/assets/build` fica reservada; não adicionar arquivos públicos com nomes estáveis nela.
- `public/sw.js`: cache-first para bundles fingerprinted; os demais assets continuam revalidando. Reload explícito consulta a rede. API, credenciais, uploads privados e navegações autenticadas não entram no cache compartilhado de assets.
- `public/_headers`: cache privado/no-store nas rotas operacionais e checkout; manter o CSP e noindex. Não ativar cache global de HTML nem Cache Everything para APIs/autenticação.

## Rotina de auditoria

Usar `supabase/diagnostics/infra-health.sql` no SQL Editor, em transação read-only. Não publicar snapshots operacionais, IDs internos de usuários/lojas, comandos de cron, tokens, payloads ou logs brutos no GitHub. Compare intervalos consistentes; contadores cumulativos desde stats_reset não representam taxa atual.

| Frequência | Verificação | Decisão |
| --- | --- | --- |
| Semanal | Health/Security/Performance Advisors, consultas e tamanho das tabelas | Priorizar chamadas caras e frequentes; medir antes e depois |
| Semanal | Cron: agenda, sucesso, duração e crescimento de histórico | Preservar pontualidade; aprovar retenção antes de apagar registros |
| Mensal | Índices usados, FKs, tabelas e dependências | Remover somente após janela representativa e análise de constraints, código e rollback |
| Mensal | RPCs SECURITY DEFINER e grants | Classificar chamadas públicas, internas e autenticadas; testar anon, membro, outra loja e admin master antes de restringir |
| A cada release | Migration history no Supabase vs Git, build identity no Worker | Não reaplicar migration antiga nem publicar artefato divergente |

## Próximas etapas condicionadas a evidência

1. Avaliar erros/transações e consultas por janela (não inferir falha a partir de rollback acumulado); reduzir polling duplicado e chamadas redundantes por tela apenas com evidência de código/logs.
2. Planejar retenção de cron e telemetria com aprovação. Histórico não é dado comercial, mas é importante para diagnóstico; não apagar sem janela acordada.
3. Revisar os avisos de RLS e funções privilegiadas individualmente, inclusive compatibilidade de checkout, PWA, chat, pagamentos e fitness. Não converter indiscriminadamente SECURITY DEFINER em INVOKER.
4. Mapear tabelas antigas em três estados: em uso, compatibilidade histórica, candidata a descontinuação. Confirmar dependências no banco, frontend, Edge Functions, jobs, integrações e repositórios separados antes de arquivar/retirar.
5. Cloudflare dashboard: verificar Worker ativo, domínio, Build/Deploy, analytics de requisições, CPU/erros e taxas de cache dos assets. Usar regras específicas por host e caminho. Não aumentar plano nem habilitar recursos pagos sem autorização.

## Verificação / release

```sh
node scripts/infra-efficiency-db-test.mjs
npm run test:pwa
npm run typecheck
npm run build
```

O teste de banco usa PGlite isolado, com registros sintéticos. Confirma equivalência dos indicadores, fuso inválido e fuso válido alternativo, isolamento por loja, grants e idempotência. O teste PWA mede chamadas de rede e garante cache restrito. Em preview verificar `/build-info.json`, HTML atualizado, requests de bundles sob `/assets/build/`, Cache-Control immutable, arquivos estáveis revalidáveis e rotas sensíveis no-store. Testar vitrine, onboarding, admin lojista, admin master, pagamento e PWA.

Rollback do Worker: retornar à versão anterior pelos Deployments do Cloudflare ou reverter o commit, sem alterar DNS. Rollback SQL, se necessário: migration inversa específica para a cláusula de fuso (preservando resto da função) e somente os cinco novos índices identificados; não usar restore global ou reset da base para esse ajuste. Rever dependências e manter histórico de rollback. Não aplicar automaticamente alterações pendentes ao banco sem revisão.
