# Revisão de densidade das telas

O VendeWeb mantém seus componentes React e usa o Flutter Material como referência para espaçamento, navegação adaptativa e alvos de toque. A densidade reduz os espaços entre seções. Em larguras móveis ou com ponteiro grosso, os controles principais usam alvos de 48 px. O movimento acompanha a abertura de detalhes e a troca de imagens, com respeito à preferência de movimento reduzido do dispositivo.

## Cobertura por área

| Área | Entradas e estados cobertos |
| --- | --- |
| Painel da loja | Início, primeiros passos, análises, financeiro, catálogo, criação e edição de produto, categorias, estoque, locais de estoque, pedidos, entregas, configurações, vendas presenciais, plano, módulos, negócio, operação, assistência de IA, automações e atendimento |
| Oficina 3D | Orçamentos, produção, custos, sociedade, catálogo, materiais, pedidos e financeiro da oficina |
| Fitness | Hoje, pessoas, atendimentos, treinos, alimentação, avaliações, agenda, contratações, financeiro, loja, equipe, ajustes e parcerias |
| Beleza | Agenda, serviços e variações, equipe, clientes, caixa, insumos, políticas e solicitações |
| Locações | Fila de reservas, consulta de datas, calendário, equipamentos, manutenção, catálogo público e página do pedido de evento |
| Admin Master | Início, operação, lojas, indicadores, solicitações, planos, pagamentos, demonstração, expansão, diagnóstico, IA, módulos, segmentos, login e segundo fator |
| Área pública | Apresentação da plataforma, vitrine, busca e categorias, produto, carrinho, checkout, confirmação do pedido, Pix, conversa, eventos, cadastro, confirmação de conta, recuperação e redefinição de senha, portal do aluno, portal profissional e página não encontrada |
| Proteções e rotas antigas | Primeiro acesso, acesso restrito e redirecionamentos de rota seguem os fluxos existentes |

## Prioridades por ramo

| Ramos | Controles e informação em destaque |
| --- | --- |
| Alimentação e confeitaria | Busca, categorias, pedido e retirada. Informações de compra sob demanda. |
| Comércio e floricultura | Foto, nome e preço no catálogo. Detalhes e variações na página do produto. |
| Impressão 3D | Orçamento, fila e custos com a hierarquia da oficina. Campos especializados continuam nas suas seções. |
| Locações | Reservas e pendências antes da consulta de período. Pelo calendário, selecionar datas abre a consulta já preenchida. |
| Serviços, personal e nutrição | Agenda, clientes ou pacientes, propostas e registros conforme os módulos autorizados. |
| Fitness | Cadastro, agenda e registro de venda no primeiro grupo. Atalhos complementares em **Mais ações**. |
| Criadores | Campanhas, parcerias e links em listas compactas. |
| Beleza | Agenda, sinais e recebimentos em destaque. Os formulários de criação aparecem abertos quando a lista está vazia e recolhidos quando há registros. |

## Revisão manual com a loja piloto

1. Abra a vitrine Doce Lua no computador e no celular. Busque um item, altere a categoria, abra o produto e passe pelo carrinho até a revisão do pedido.
2. No painel de alimentação, abra **Entregas**, expanda **Adicionar bairro ou cidade**, preencha alguns campos e recolha. Ao expandir novamente, confira se o preenchimento continua disponível.
3. Na DuoForma, percorra orçamento, produção e custo. Abra uma foto, troque de imagem e compare a primeira dobra do painel com a versão anterior.
4. Na loja piloto de locações, abra **Reservas e equipamentos**. Confira a fila, use **Consultar disponibilidade por período** e selecione um intervalo também pelo calendário.
5. Na conta Fitness, abra **Ver agenda** e **Mais ações**. No salão, abra agenda, serviços e caixa. Confira quais formulários aparecem recolhidos quando já há registros.
6. No Admin Master, abra pendências, lojas, filtros e detalhes de uma loja. Repita com o menu recolhido e com movimento reduzido ativado.

Os testes usam dados simulados para verificar renderização, largura da página e controles. Pagamentos reais, carregamento em rede móvel comercial e desempenho no aparelho vão depender do ambiente de homologação e do dispositivo.
