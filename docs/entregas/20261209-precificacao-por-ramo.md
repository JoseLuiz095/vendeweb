# Precificação por ramo e nível

- 33 preços, em centavos, editáveis pelo Master; tabela pública de preços sem dados de clientes.
- Landing, cadastro, comparação de planos e simulação consultam a tabela. Na ausência da migration, a landing e cadastro mantêm o preço global existente.
- Novos cadastros pagos aprovados com perfil de ramo e cobrança padrão recebem o preço do ramo. Trocas de plano usam o perfil registrado; renovações preservam o valor contratado, salvo agendamento explícito de ramos. A confirmação mantém o valor da cobrança emitida.
- Nenhum backfill, nenhuma alteração automática nas lojas antigas, nenhuma mudança de política comercial negociada.

## Implantação e validação obrigatórias
A produção observada não contém os RPCs de agendamento das migrations 20261203120000 e 20261203121000. Verificar histórico e aplicar pré-requisitos em ambiente isolado, inclusive revisão da função de confirmação de pagamento e de cortesia de 20261029121944 (definição ativa observada diverge do repositório). Não aplicar diretamente no banco compartilhado sem esse teste.

Validar com fixtures: valores 11 x 3; alteração pelo Master e rejeição de lojista/anon; nova aprovação com perfil; renovação padrão com preço antigo; isenção, negociação e cortesia; troca de plano com preço do ramo; agendamento multirramos (maior preço do nível), confirmação e imutabilidade de cobrança; rejeição de acesso a outra loja. Validar cadastro, PIX, comparação, criação manual de loja e mobile antes da publicação.

## Escopo restante
Limites operacionais por ramo, ciclo anual, telemetria de custo e receita por ramo não foram implementados nesta etapa. Criação manual pelo Master ainda requer integração com o provisionamento Edge. A PR é draft até validar a integração do banco e os fluxos.
