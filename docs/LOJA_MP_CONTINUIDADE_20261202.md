# Loja e Mercado Pago — 02/12/2026

Base remota: `a6ad4798504cf0a1fb792c9fd6455293258c4501`. Alterações locais de outras conversas foram preservadas. Escopo core: preparação explícita de catálogo; regras específicas de segmentos e pagamentos permanecem nos módulos existentes.

## Diagnóstico confirmado

- Produção: `food_platform_seed_new_store` inseria Lanches, Porções, Bebidas e Sobremesas em todos os ramos, exceto Fitness. Cadastro público só aplicava o ramo depois de criar a conta. Master só configurava o ramo no backend para Fitness.
- Categorias alimentícias vazias foram encontradas em lojas de varejo, floricultura e personal. Nome/slug e ausência de produtos não comprovam que um dado nunca foi personalizado: não há limpeza automática.
- A configuração visual existente já distingue 11 ramos. A revisão reutiliza esses perfis e as regras de permissões. Exemplos de categorias passam a refletir cada ramo. Não foram criados produtos, adicionais, taxas ou serviços fictícios.
- Mercado Pago: uma conexão OAuth armazenada na DuoForma, com expiração registrada em 23/05/2027. Isso não comprova que o provedor ainda aceita o token. Flag `food_mp_test_orders_feature.enabled=false`; nenhuma tentativa de pedido comercial vinculada e zero entradas no ledger de confirmação. Pedidos isolados: 18 pendentes e 7 falhos (5 Pix e 2 cartão); nenhuma confirmação paga encontrada.
- Funções implantadas: OAuth v46, isolado v25, checkout de teste v31 e webhook de teste v28. A implantação do OAuth é anterior ao diagnóstico de consulta de 30/11. A migration `20261130154248` desse diagnóstico não está no histórico remoto consultado. Não confundir código na main com versão em produção.

## Implementação preparada

- Cadastro público e Master perguntam o que será vendido e mostram categorias editáveis antes da criação. Tipos separados por vírgula viram categorias, sem inferência por IA. A interface inclui exemplos por ramo, inclusive impressão 3D, confeitaria e serviços.
- RPC v3 conclui cadastro, perfil e categorias na mesma transação. Repetir com conta existente preserva sua loja. O cadastro seguro chama o wrapper exclusivo de service_role.
- Inicialização de catálogo autorizada por loja, validada no servidor, com marcador de aplicação única. Nunca atualiza ou apaga categoria existente; conflitos de slug são preservados. Nenhuma concessão de módulo é feita por essa RPC.
- Seed legado mantém bairros de Linhares desativados e deixa de inserir categorias alimentícias indiscriminadas. Não altera bairros, produtos ou categorias já gravados. Clientes antigos podem criar catálogo vazio até atualizar a interface.
- Master prepara o perfil no servidor para todos os ramos. Mantém MFA, convite, senha temporária, assinatura, regras Fitness e rollback restrito à loja recém-criada.
- Tela Categorias sugere revisão de grupos alimentícios ativos e vazios em ramos não alimentícios. O lojista pode editar ou ocultar pelo formulário existente. Não classifica esses grupos como definitivamente errados nem os remove.

## Validações executadas

| Ambiente | Cenário | Resultado |
|---|---|---|
| PostgreSQL descartável (PGlite) | Inicialização dos 11 ramos, repetição, personalização, conflito de slug, outro usuário, dados inválidos, rollback do cadastro, usuário existente, bloqueio anon | 62 verificações passaram; contratos legados são fixtures mínimas |
| PostgreSQL descartável (PGlite) | Segmentos, concessões, operações e RLS existentes | 96 verificações passaram |
| Node local | Perfis e temas por ramo | Passou |
| Node local | Mercado Pago: OAuth, Pix/cartão sintéticos, HMAC, vínculo de vendedor/loja, idempotência, recusa, replay e isolamento | 134 testes passaram; nenhum pagamento real enviado |
| Node local | Sintaxe dos seis arquivos TS/TSX alterados | Passou |
| TypeScript local | Projeto completo | Bloqueado por dependências recentes ausentes; download npm falhou com ENOTFOUND. Os erros observados são em componentes externos ao diff. Requer CI, não equivale a typecheck aprovado |
| PostgreSQL nativo | Teste concorrente do diagnóstico OAuth | Não executado: requer FOOD_DB_TEST_RUNTIME com embedded-postgres/pg |
| Navegador conectado | Login no VendeWeb | Webview não anexou. Solicitada sessão do usuário no Edge, sem pedir senha/token |
| Playwright | Cadastro e edição inicial em 390/1366px; revisão de categoria existente sem gravação | Implementado, aguarda CI |

## Publicação e próximos passos

Não publicar sem CI/typecheck/build/UI aprovados. Após aprovação: revisar migration isolada; aplicá-la sem reaplicar histórico pendente; publicar somente as duas funções de criação alteradas; integrar frontend e verificar revisão servida e fluxos. Não habilitar Mercado Pago em produção com base em testes sintéticos.

O próximo teste do provedor depende de uma sessão autorizada na DuoForma. Consultar status e uma order existente antes de nova tentativa; registrar código HTTP, status e request-id sem tokens. Identificar aplicação/ambiente/vendedor/comprador pela evidência do provedor. Se persistir recusa, preparar dados para suporte, sem atribuir causa com base apenas no nome do erro. Não conectar outra vendedora sobrescrevendo o slot atual como se fosse armazenamento de múltiplas contas.

Documentação oficial consultada: [Pix Orders](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/integration-test/pix), [erros Orders](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-management/integration-errors/api). As páginas atuais apresentam orientações conflitantes sobre credenciais de teste. Não trocar credencial ou remover verificações de ambiente por suposição.

## Implementation Report

### Verified
- [x] HMAC e reconciliação verificados em cenários sintéticos; pedido só pode ser creditado depois de consulta autenticada ao provedor e validação de vínculo, moeda, valor e status.
- [x] Credenciais cifradas por loja no piloto; origem, usuário e vendedor são validados; idempotência e falhas fechadas cobertas pelos testes locais.
- [x] Inventário remoto e estado do ledger consultados sem ler tokens.

### Needs attention
- [ ] Comparar implementação remota do OAuth com diagnóstico mais recente antes de implantá-lo.
- [ ] Validar credenciais e fluxo bem-sucedido na conta do provedor, retorno ao cliente e confirmação Pix correspondente.
- [ ] Validar notificações reais e repetidas, isolamento entre lojas e regras de pagamento comercial.
- [ ] Checklist oficial/homologação não consultados: conector Mercado Pago não foi encontrado na descoberta disponível. Não houve avaliação oficial da qualidade.

### Blockers (must fix before production)
- [ ] Não há evidência de pagamento confirmado pelo Mercado Pago nesta rodada. Piloto isolado não representa checkout comercial concluído.
- [ ] Conexão armazenada com data futura não comprova autorização ativa nem coerência completa entre aplicação e participantes.

### Next steps
1. Concluir CI do catálogo e corrigir qualquer falha antes de publicar essa frente.
2. Entrar na DuoForma pelo Edge para permitir consulta do provedor; não compartilhar segredos no chat.
3. Executar fluxo positivo e cenários negativos no provedor e revisar integração antes de liberar produção.

### Resources used
- Código atual da main, funções remotas e SQL somente leitura.
- Testes locais e documentação oficial do Mercado Pago; revisão de segurança local.

**Scores**: qualidade oficial não verificada; não há pontuação de produção. **Verdict**: Mercado Pago bloqueado para produção; catálogo aguarda CI e implantação verificada.
