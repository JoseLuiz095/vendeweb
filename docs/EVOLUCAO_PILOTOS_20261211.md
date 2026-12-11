# Evolução dos quatro pilotos — entrega incremental (11/12/2026)

## Escopo desta PR

- Alimentício e confeitaria: planejamento de pedidos confirmados/recebidos em aberto, itens a repor, horizonte de hoje/amanhã/semana e previsão bruta de insumos pelas fichas existentes. Não executa baixa de estoque, não calcula compra líquida nem assume conversão de pesos/opções.
- Aluguel: calendário por dia, sete dias e mês com filtro de equipamento, tarefas de montagem/retirada, alerta de sobreposição e acesso à consulta de disponibilidade existente. Migration aditiva proposta para estender a validação transacional da reserva aos horários logísticos cadastrados: mantém o lock do ativo, separação por loja, solicitações retidas e capacidade de unidades. Não foi aplicada a produção.
- Impressão 3D: simulador de capacidade da fila por quantidade de impressoras e horas de capacidade diária; reaproveita a agenda existente e os cálculos por peça/lote, sem modificar a calculadora que está em trabalho separado. Não aloca automaticamente por máquina.
- Fitness/Nutrição: acesso à fila de revisões existente direto no painel de hoje; check-in de histórico de aluno individualmente autorizado, com intervalo configurável e pedidos de orientação não revisados. Não inventa ausência de treino, prescrição, vencimento ou cobrança.

## Validação

- 6 testes de lógica local e 7 cenários de guarda logística em PGlite descartável.
- A cópia parcial do repositório não permite garantir build integral: dependências e contratos atuais ausentes. A verificação de tipos precisa passar na CI da base completa.
- Migration precisa de revisão, teste com o histórico atual de migrations e concorrência em PostgreSQL real. Não houve DDL, DML nem pedidos de teste na produção. Somente metadados de schema e triggers foram consultados.
- O CLI Supabase local não estava disponível; o arquivo foi nomeado pelo timestamp UTC do ambiente, seguindo convenção existente. Conferir a lista remota antes de aplicar.
- A consulta pública/anônima de disponibilidade ainda não inclui janela logística; o novo guard bloqueia a gravação conflitante, sem prometer disponibilidade pública antecipada. Aviso no painel é consultivo. Não combinar com migrações antigas em lote.

## Continuidade (não concluído nesta PR)

A aprovação do escopo estratégico não significa que todos os itens estejam implantados. Antes de declarar o programa concluído, implementar e testar os itens abaixo, conferindo o que já existe na main:

| Área | Incrementos seguintes |
| --- | --- |
| Aluguel | Antecipar janela logística também nas APIs de disponibilidade; intervalo configurável de transporte/limpeza e manutenção; frota física por serial/QR; reserva manual e remarcação; combos e capacidade conjunta; orçamento/aceite; caução e saldo conciliados; política de cancelamento; foto, checklist, prova de entrega; lembretes; preços por período; fila de espera; roteiro e rentabilidade por ativo. |
| Alimentício | Produção por lote/rendimento e validade; consumo real e compras líquidas sem dupla baixa; capacidade por dia; proposta versionada para eventos independente de encomenda normal; cardápio por horário; recompra, fidelidade, sazonalidade, etiquetas, fornecedores; comandas/mesas, cozinha por estação, divisão de contas; cardápio semanal e rotas. |
| Impressão 3D | Consolidar testes de cálculos com a PR da calculadora; alocação real por máquina, reserva de material; comparação estimado/real; aprovações e versões de orçamento, acompanhamento da fabricação; carretéis, manutenção, etiquetas, personalização, fatiador e monitoramento. |
| Fitness/nutrição | Validar login, recuperação, vínculo e consentimento em ambientes de teste; central de atenção agregada com sinalizadores autorizados; check-ins persistidos/retorno; renovação contratual e recorrência; versões de fichas, agendamento/remarcação e lembretes; pacotes e grupos; materiais educativos, relatórios e dispositivos. |
| Compartilhado | Homologar e ampliar a importação WhatsApp existente (texto, OCR e revisão), propostas comerciais versionadas e links seguros, automações opt-in, CRM, indicadores acionáveis, assistente operacional e indicações de parceiros por loja. |

A ordem de entrega prioriza regras financeiras e de disponibilidade. Integrações externas, dados de saúde e pagamentos exigem homologação própria. Não habilitar automaticamente módulos, alterar regras de cobrança de clientes nem publicar dados de lojas piloto no GitHub.
