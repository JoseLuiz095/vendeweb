# VendeWeb · diagnóstico e prioridades de homologação

Base de 30/12/2026 em [2de1bf88](https://github.com/JoseLuiz095/vendeweb/commit/2de1bf88c76e78efb66640a1e2a7c478fa7aedf0). Nenhum PR aberto no início. [Inventário por rota e arquivo](COBERTURA_20261230.md) com 69 entradas do roteador e uma entrada separada para Pix, incluindo aliases, páginas de erro e redirecionamentos, e 280 arquivos TSX. Uma entrada pode abrir várias ferramentas. A contagem não representa 280 telas distintas. [Capturas antes e depois](#evidências-de-homologação).

## Decisões para a operação

| Prioridade e evidência | Intervenção | Impacto para quem usa e valor comercial | Esforço e risco |
|---|---|---|---|
| P0 · recuperação compartilhada | Distinguir perda de conexão, falha de arquivo e falha de renderização. Oferecer continuidade sem apagar o formulário quando ainda estiver montado. Corrigir o destino de login do Master. | Evitar redigitação e reduzir encaminhamentos errados ao suporte. | Médio. Risco de recarga durante edição. Testar cache, foco e permissão. |
| P0 · contratos de acesso | Conciliar permissões dos fluxos substituídos com os controles das entregas do portal. | Proteger a relação entre profissional e aluno. | Alto. Rever papel, loja, identidade e clientes antigos em ambiente autorizado. |
| P1 · capacidade 3D | Usar o código da resposta quando o serviço envia detalhes descritivos. Bloquear gravação de uma previsão desconhecida. Separar total da oficina de horas por máquina. | Recuperar o planejamento sem alterar produção, estoque ou lucro. | Médio. Verificar rede, troca de data, retorno inválido e permissões. |
| P1 · navegação por ramo | Conferir as ações do playbook com o menu disponível para o perfil e o módulo. Medir abertura até a primeira ação útil. | Menos buscas por ferramentas escondidas. | Médio. Atalho oculto não substitui autorização no servidor. |
| P2 · indicadores | Exibir a origem e a janela dos números. Oferecer relação de pendências filtrada, inclusive quando um indicador não responder. | Melhor decisão e demonstração comercial verificável. | Médio. Evitar consultas extras e confundir ausência de dados com zero. |

A Central registra incidentes de interface em rotas públicas e administrativas. A mensagem anterior associa conexão e versão em uma hipótese única. Não é possível atribuir retroativamente cada evento à rede. Na oficina, a resposta de função ausente pode trazer texto em details e o identificador em code. O tratamento antigo compara apenas details. Os avisos anteriores de coluna inexistente merecem monitoramento por versão antes de reabrir uma correção. Eventos iniciados e concluídos têm cobertura parcial. Não se pode deduzir adoção ou abandono por tela.

## Checklist de jornada

Os números indicam etapas de negócio para testar, sem contar toques ou medir o tempo. Em todas as jornadas, testar carregamento, vazio, falha e recuperação. Em mutações, repetir a confirmação e validar o resultado persistido com a mesma loja e acesso negado por outra.

| Superfície | Etapas a conferir | Oportunidade e limite |
|---|---|---|
| Comercial e cadastro | 4 · segmento → condição do plano → cadastro → confirmação | Reusar segmento e mostrar o preço vigente. Conferir demonstração ativa e não anunciar piloto. |
| Login e preparação | 4 · acesso → loja → modo → primeiros passos | Retomar destino após autenticação, mantendo troca de senha e acesso limitado. |
| Painel e relatórios | 3 · período → indicador → pendências | Abrir a lista com o mesmo período e loja. Distinguir indisponível de zero. |
| Catálogo e categorias | 4 · localizar → editar → categoria → salvar | Preservar foto e custo, selecionar nova categoria e manter busca ao voltar. |
| PDV e pedidos | 4 · ponto → itens → cobrança → entrega | Manter o ponto em venda avulsa, evitar dupla baixa e respeitar retirada futura. |
| Estoque e produção | 4 · insumo → local → movimento → saldo | Conferir disponibilidade por origem e destino, reserva, perda e custo. |
| Agendas e CRM | 4 · cliente → horário → atendimento → histórico | Usar cadastro existente. Capacidade por profissional e por equipamento são regras distintas. |
| Financeiro e plano | 4 · lançamento → comprovante → conferência → conciliação | Pix manual. Não concluir entrega futura só por pagamento. Não mudar preço na troca de ramo antes da renovação. |
| Configuração, IA e comunicação | 3 · buscar → abrir campo ou conversa → concluir | Preservar rascunho, foco, escopo do pedido e expiração. Conferir notificação sem permissão de push. |
| Vitrine e checkout | 5 · ponto → item → carrinho → revisão → pedido | Restaurar opções na volta, revalidar no servidor e preservar o carrinho após falha. |
| Portais | 4 · identificar → autorizar → executar → retomar | Conferir bloqueio até liberação, autoria de documentos e retomada sem duplicar a série. |
| Master | 4 · MFA → loja ou ramo → incidente → ação | Distinguir falha isolada e recorrência por recurso. Não expor dados do cliente. |

## Especialização e referências de mercado

O cadastro oficial distingue personal de academia e alimentação de confeitaria. Os links documentam padrões consultados em 30/12. Cada hipótese precisa ser confrontada com o fluxo existente antes de implementar.

| Ramo | Referência | Critério de valor a verificar |
|---|---|---|
| Alimentação | [Saipos](https://saipos.com/sistema/restaurante/monitor-kds-para-restaurante) | No piloto de retirada, acompanhar PDV, preparo e entrega sem digitar o pedido de novo ou somar locais. |
| Doces e confeitaria | [Hotplate](https://www.hotplate.com/) | Somar itens por janela de retirada excluindo cancelados. Preservar mínimo de encomenda. |
| Produtos e varejo | [Shopify](https://help.shopify.com/pt-BR/manual/inventory-and-locations/inventory-transfers/receiving-and-managing-transfers) | Rastrear variante por ponto. Validar com o lojista a necessidade de recebimento parcial antes de alterar o saldo. |
| Impressão 3D e personalizados | [Prusa](https://blog.prusa3d.com/3d-printing-price-calculator_38905/) | Reabrir material, horas, energia e margem. Cruzar orçamento com lote sem baixar consumo estimado. |
| Aluguel e eventos | [Booqable](https://help.booqable.com/en/articles/12505664-how-to-schedule-downtime-for-your-products) | Revelar indisponibilidade por manutenção e conflito antes de registrar sinal. |
| Serviços | [Jobber](https://help.getjobber.com/en/articles/converting-a-quote-to-a-job/) | Verificar se uma nova tentativa de conversão do orçamento aceito conserva uma única OS. |
| Floricultura | [Floranext](https://floranext.com/floranext-delivery-manager/) | Atualizar uma entrega mantendo rota, dedicatória e lista do dia. |
| Personal trainer | [Trainerize](https://help.trainerize.com/hc/en-us/articles/360043632452-How-to-Schedule-Appointments-on-the-Web) | Chegar do compromisso à avaliação do aluno certo sem repetir a busca. |
| Fitness e academia | [Trainerize](https://help.trainerize.com/hc/en-us/articles/208688946-How-do-clients-and-trainers-track-workout-stats) | Registrar série, descansar e sincronizar uma vez após reconexão. |
| Nutrição | [Nutrium](https://help.nutrium.com/pt/articles/1592495-como-imprimo-ou-crio-um-pdf-do-meu-plano) | Manter autoria, versão e acesso individual ao plano aprovado. |
| Influenciador digital | [Shopify Collabs](https://help.shopify.com/pt-BR/manual/promoting-marketing/collabs/creators) | Distinguir visita de venda atribuída. Indicar dados insuficientes. |
| Beleza e estética | [Fresha](https://www.fresha.com/en-GB/help-center/knowledge-base/calendar/259-set-up-and-manage-your-waitlist) | Validar duração e profissional no encaixe e simular dois aceites da mesma vaga. |

## Reaproveitamento e limites técnicos

- O catálogo de funções foi cruzado com referências no cliente. Uma busca literal não reconhece versões compostas dinamicamente, funções internas, triggers e substituições. O cadastro de compra com insumo novo é candidato à conferência de equivalência com o fluxo financeiro. Atalhos antigos de entrega de treino têm substitutos autenticados e não devem voltar ao menu.
- O projeto já utiliza [Recharts](https://github.com/recharts/recharts) 3.11.3 com React 19 na camada de gráficos. Reutilizar com alternativa em tabela. [TanStack Virtual](https://github.com/TanStack/virtual) tem adaptador React mantido na linha 3. Ambas as bibliotecas usam MIT. Só considerar virtualização após medir listas reais, revisar dependências transitivas, avisos de segurança e testar teclado, impressão e altura variável. Nenhuma biblioteca nova ou serviço recorrente nesta rodada.
- Conferir o contrato de cada RPC com autorização no servidor. RLS habilitada por si só não comprova isolamento. A criação de pedido público continua mediada pelo checkout. As verificações de navegador usam dados sintéticos. Uso real, ganho de conversão e tempo poupado exigem medição separada.

## Evidências de homologação

Playwright em Chromium com dados fictícios e movimento reduzido. Os recortes mostram os componentes alterados na mesma largura. Para o planejamento foi simulada a indisponibilidade da versão por impressora, com 10 horas de oficina e 2 horas comprometidas.

| Fluxo | Antes | Depois |
|---|---|---|
| Recuperação · 320 px | ![Antes](evidencias/20261230/antes-320.png) | ![Depois](evidencias/20261230/depois-320.png) |
| Recuperação · 390 px | ![Antes](evidencias/20261230/antes-390.png) | ![Depois](evidencias/20261230/depois-390.png) |
| Recuperação · 768 px | ![Antes](evidencias/20261230/antes-768.png) | ![Depois](evidencias/20261230/depois-768.png) |
| Recuperação · 1366 px | ![Antes](evidencias/20261230/antes-1366.png) | ![Depois](evidencias/20261230/depois-1366.png) |
| Produção 3D · 390 px | ![Antes](evidencias/20261230/antes-capacidade.png) | ![Depois](evidencias/20261230/depois-capacidade.png) |
