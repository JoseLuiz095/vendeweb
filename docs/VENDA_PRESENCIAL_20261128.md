# Venda presencial com conferência

Classificação: `shared_future`, disponível por adesão em todos os segmentos com produtos físicos. Base: `main` 2219a958. Entrega solicitada: implementação, validação e PR; sem merge nem alteração de produção.

## Decisões e requisitos

- Cliente pega e paga diretamente por Pix ou dinheiro, sem abrir pedido.
- Lojista ativa em Configurações; recurso desligado por padrão.
- Separar produtos por local e período/evento; reposições e retiradas registradas com motivo.
- Quantidades separadas ficam sob custódia deste controle, fora do saldo vendável online. Sobras e retiradas retornam ao local de origem, sem tocar reservas de pedidos.
- Conferir sobras, perdas/cortesias, Pix recebido no extrato e dinheiro efetivamente contado. Não alegar confirmação bancária automática.
- Comparar recebimentos com saídas a preços congelados na abertura. Divergências precisam de justificativa; conferência permanece identificada como manual.
- Arte com identidade, produtos selecionáveis e Pix geral sem valor ou por produto com valor, imagem e impressão/PDF. Excluir da arte não inativa o catálogo; inativos não entram em novos períodos.
- Não gerar pedidos fictícios nem duplicar receitas em Financeiro. Este controle tem histórico próprio, não calcula lucro sem custos nem comprova pagamento por cliente.
- Isolamento por loja, servidor calcula preços/quantidades, operações atômicas e idempotentes.

## Progresso

Implementados: configuração opcional para todos os ramos, navegação condicionada à ativação, tela por ponto/período, separação/retorno atômicos, reposição/retirada auditadas, contagens, fechamento manual com revisão, justificativa de divergência, cancelamento com devolução e histórico. A tela mantém impressão e fechamento em etapas recolhíveis e perdas/cortesias como opções adicionais.

A arte usa nome/logo/cor da loja, preços congelados, seleção independente do catálogo, Pix geral sem valor ou unitário por produto, paginação A4, download PNG e impressão/salvar PDF pelo navegador. A chave/recebedor vêm da configuração Pix existente; nenhum gerador externo é contratado.

As quantidades sob custódia deixam o saldo vendável da origem e retornam apenas por retirada, sobra ou cancelamento. O total físico da loja é saldo dos locais mais as unidades ainda sob custódia; esse último valor fica no controle de venda presencial. Não somar sobras e reservas como unidades novas. Não misturar os mesmos produtos com saídas de pedidos online: a separação física é responsabilidade do lojista.

Na base atual, o ajuste genérico de estoque permite saldo abaixo de reservas futuras. Por isso esta RPC verifica explicitamente `quantidade <= greatest(saldo - reservado, 0)` antes de separar/repor, sob lock do produto e do saldo. Não depende de uma restrição histórica removida.

Os comandos usam lock da loja e ordem estável dos produtos, idempotência com comparação de payload e revisão do período para impedir fechamento com dados desatualizados. RLS protege leitura; não há DML direto nas tabelas novas. Histórico identifica autor e data. Impede desativar local/controle de estoque enquanto houver custódia aberta.

## Validação e implantação

- `npm run test:counter-sales`: 51 verificações em PGlite usando a migration nova e os helpers de estoque da versão atual, mais 3 testes de Pix (campo de valor, chave, CRC e bloqueio de cobrança dinâmica).
- PostgreSQL 17.9 isolado: os mesmos cenários e concorrência em duas conexões, 60 verificações. Retry de fechamento, duas chaves para o mesmo fechamento e disputa da última unidade disponível.
- Regressões de integrações/estoque: reparo operacional (94), guards multiempresa (44), produtos (17), vendas (88), transações de insumos (37), transferências (51) e modo simples (12), todos aprovados.
- Fluxos críticos, segurança e smoke (177 verificações) aprovados.
- TypeScript e build de produção aprovados; há avisos já existentes de bundle grande e Turnstile não configurado no ambiente local.
- 10 testes de interface aprovados cobrem ativação em alimentação, impressão 3D e academia; fechamento em 320/390/768/1366 px; diferença, retry de resposta perdida, dois tipos de QR Code, download/impressão e indisponibilidade do banco. Dados fictícios com API simulada, sem recebimentos reais.

### Como usar

1. Configurações → Venda presencial → ativar. O menu Vendas presenciais aparece.
2. Separar produtos para um novo período: nome do ponto/evento, local de origem e quantidades.
3. Abrir Gerar material para o ponto, escolher produtos e tipo de QR, gerar, conferir recebedor/preços e imprimir ou baixar.
4. Ao encerrar, abrir Conferir e encerrar, contar sobras e eventuais perdas/cortesias, informar Pix do extrato e dinheiro em mãos. Confirmar as duas conferências, justificar eventual diferença e revisar antes de fechar.

### Implantação e limites

Migration nova `20261128100000_food_counter_sales.sql` revisada e incluída na PR, sem aplicação em produção. Antes da publicação, conferir presença de `food_adjust_location_stock_v1(uuid,uuid,uuid,integer,text,uuid)`, tabelas de estoque por local, FK composta dos produtos e `food_is_store_admin(uuid)`. Aplicar somente a migration nova na sequência revisada do projeto; não executar `supabase db push` para reaplicar o histórico compartilhado.

Depois de aplicar, validar com uma loja de teste: ativar, separar, gerar material, repor/retirar, conferir com diferença e encerrar; verificar saldos da origem e reservas existentes. Só então habilitar o recurso na loja desejada. Não houve merge, deploy, alteração de banco remoto, pagamento real ou conciliação com extrato bancário. O QR deve ser testado no app bancário pelo recebedor antes de distribuir.

A consulta mostra todos os períodos abertos retornados pelo backend e os últimos 50 encerrados; histórico completo permanece persistido. Não há edição/reabertura de fechamento nesta primeira versão. Identificar pagador automaticamente e consolidar este controle no Financeiro não fazem parte desta entrega; os recebimentos conferidos permanecem no histórico próprio.
