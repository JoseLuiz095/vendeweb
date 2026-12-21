# Operação de Serviços, Aluguel, Floricultura e Campanhas

| Jornada | Onde testar | Resultado esperado |
| --- | --- | --- |
| Serviços | Operação → Gestão comercial e O.S. → Orçamentos | Preencha escopo, preço e prazo. Depois da confirmação real do cliente, registre o aceite e o responsável. Abra a OS e confira as etapas e o checklist. Use Criar aditivo de escopo para submeter um novo orçamento à aprovação. Cada aceite preserva sua versão e o aditivo mantém a mesma OS. Esta operação não confirma recebimento. |
| Aluguel e Eventos | Módulos → Aluguel → Reserva → Equipamentos e logística do evento | Confira as reservas do mesmo evento e abra a reserva que precisa de saída ou devolução. As ações existentes continuam usando a reserva e o histórico correspondente. O código mostrado identifica a reserva. O cadastro físico, a manutenção por unidade e o teste concorrente correspondente são pendências. |
| Floricultura | Operação → Pedidos → Saídas do dia | Confira comprador, destinatário, arranjo e cartão, quando esses dados constarem do pedido. Registre o motivo de uma tentativa para manter o pedido na fila de reentrega, ou confirme a entrega com a ação existente. Pedidos de retirada ficam fora da fila. O checkout comum atual não preenche os campos legados de destinatário e cartão. |
| Influenciador Digital | Operação → Campanhas | Compartilhe o link de campanha e confira visitas identificadas, vendas pagas, vendas revertidas ou canceladas e pedidos sem atribuição. O último identificador explícito vale por 30 minutos na mesma aba e loja. Navegação sem origem retém o identificador durante esse período. A chegada em outra loja usa uma chave própria. O checkout verifica a campanha ativa na loja e preserva a atribuição no reenvio. A contagem de vendas usa o período de criação do pedido e seu estado atual; o contador de reversões mede pedidos já confirmados que saíram do estado pago ou foram cancelados. |

A operação usa as permissões e entradas existentes. A home e o cadastro continuam exibindo os benefícios liberados. O Admin Master acompanha a ativação dos módulos existentes. Nesta rodada as métricas de campanha e os dados de atendimento são de uso da loja e não ganham uma visão de plataforma.

## Contratos com as outras rodadas

- Chat 1. A identidade física de Aluguel só pode participar da reserva quando as consultas pública e administrativa e os guardas de escrita usarem o mesmo saldo, com a mesma trava do ativo. O evento usa o contrato atual por reserva. A fila de Floricultura conclui pelo atualizador de status dos pedidos, que aciona a regra existente de estoque.
- Chat 2. A Central Comercial, Pedidos, Módulos e Operação fornecem os pontos de entrada. O painel Hoje continua usando os atalhos e as consultas existentes. O aceite trabalha com a revisão persistida da Central Comercial. Campanhas reaproveita as visitas deduplicadas da URL e consulta as vendas apenas ao abrir a aba.
