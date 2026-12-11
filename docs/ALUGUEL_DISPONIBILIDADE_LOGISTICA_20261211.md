# Aluguel — disponibilidade antes da confirmação

## Problema e objetivo
A PR #358 incorporou uma guarda proposta para bloquear conflitos na gravação. As consultas de disponibilidade ainda usavam somente o período da festa. Esta entrega alinha a leitura administrativa e pública à ocupação conhecida, incluindo entrega/montagem, retirada e saída sem devolução. Não muda preço, pagamento, contrato, duração da reserva, checkout ou estoque de outros ramos.

## Comportamento esperado
- Lojista: consulta intervalo e vê unidades livres em relação ao total; manutenção bloqueia. Solicitações pendentes só ocupam a consulta administrativa se a política de retenção estiver ativa.
- Cliente: calendário de 14 dias reflete disponibilidade conservadora do dia inteiro; não exibe dados de outras reservas. Solicitações pendentes continuam contando conservadoramente, conforme contrato anterior.
- Combo: soma quantidades de componentes repetidos, divide capacidade disponível pela quantidade necessária e só anuncia disponibilidade quando todos os componentes foram consultados.
- Se a pessoa trocar rapidamente de equipamento, a resposta anterior não sobrescreve a seleção. A opção "Informar outro período" permite consultar uma janela específica pelo fluxo de agendamento; não garante reserva.
- A consulta combina o maior valor entre a contagem do guard legado no intervalo original e o pico de ocupação da janela logística, evitando anunciar capacidade que o checkout rejeitaria por essa regra.

## Ordem e isolamento
1. Aplicar/validar a migration da PR #358 antes de ativar estas consultas.
2. Função privada compartilhada, sem novas permissões.
3. RPC administrativa, mantendo autenticação e acesso por loja.
4. RPC pública, mantendo acesso exclusivo ao backend/service role e o formato da resposta.
5. Interface e testes.
As migrations foram nomeadas por timestamp UTC no padrão do repositório; a CLI local já havia falhado. A interpretação de data do RPC público segue a convenção de fuso da conexão existente; a mudança para fuso por loja e seleção de slots exatos deve ser uma PR independente. Não aplicar migrations em produção a partir deste documento.

## Critérios de aceite
- [x] Horário de retirada posterior à festa reduz unidades livres.
- [x] Horários consecutivos no limite do intervalo são aceitos.
- [x] Capacidade de duas unidades não é tratada como uma.
- [x] Solicitação retida e devolução real alteram a ocupação.
- [x] Cancelamento com equipamento em uso não o libera artificialmente.
- [x] Manutenção, publicação, isolamento de loja e ACL preservados.
- [x] Combo com falta de componente não gera disponibilidade falsa.
- [ ] Build/CI completos e teste de interface em navegadores.
- [ ] Homologação em PostgreSQL real com concorrência, incluindo a guarda da PR anterior.
- [ ] Conferência de migrations e rollout na loja piloto.

## Evidência local
17 verificações SQL em PGlite descartável e três testes de lógica de composição. A estrutura de funções e ACL atuais foi conferida somente por leitura no Supabase. Nenhuma migration foi aplicada em produção nesta tarefa. O acesso a banco de produção constatou que a função de guarda criada na PR #358 ainda não estava instalada; merge não equivale a deploy.
