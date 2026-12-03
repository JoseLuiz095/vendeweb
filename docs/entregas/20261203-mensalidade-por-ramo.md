# Mensalidades por ramo do VendeWeb

Levantamento de preços públicos em 03/12/2026. Valores em reais por mês, com contratação mensal quando a fonte oferece a opção. São referências para precificação de entrada. Recursos, limites por loja, profissional ou perfil e taxas de transação variam.

| Ramo | VendeWeb proposto | Referência de mercado | Recursos que orientaram a proposta |
| --- | ---: | --- | --- |
| Alimentação | R$ 79,90 | [Goomer Básico, R$ 99,90](https://goomer.com.br/planos) | Cardápio, pedidos, retirada, entrega e estoque por ponto |
| Doces e confeitaria | R$ 59,90 | [ConfeitariaApp, R$ 24,90](https://confeitariaapp.com.br/) e [Encomendou, preço regular de R$ 49,90](https://encomendou.com/sistema-de-encomendas-confeitaria) | Vitrine, encomendas, calendário e operação de retirada |
| Comércio | R$ 59,90 | [Nuvemshop Essencial, R$ 69](https://www.nuvemshop.com.br/planos-e-precos) | Catálogo, pedidos, estoque e checkout |
| Floricultura | R$ 69,90 | [Nuvemshop Essencial, R$ 69](https://www.nuvemshop.com.br/planos-e-precos) e [Giro Ágil Starter, R$ 89,90](https://giroagil.com.br/floricultura) | Arranjos, encomendas e operação de entrega. Giro Ágil serve como referência de logística |
| Serviços | R$ 49,90 | [AgendaPro, a partir de R$ 39,90](https://servicoagendapro.com.br/) | Catálogo de serviços, agenda e acompanhamento |
| Aluguel e eventos | R$ 79,90 | [youloca, a partir de R$ 49,90](https://www.youloca.com.br/sistema-para-locacao-de-festas) e [Nextloc, R$ 197](https://www.nextloc.com.br/) | Reservas, equipamentos, sinal, manutenção e logística |
| Personal trainer | R$ 49,90 | [MFIT, R$ 39,90 com alunos ilimitados](https://www.mfitpersonal.com.br/pages/assinaturas.html) | Agenda, treino, venda e acompanhamento |
| Fitness/Academia | R$ 89,90 | [Cloud Gym Studio, R$ 89,90 + implantação](https://cloudgym.io/) e [Tecnofit, referência de R$ 269](https://www.tecnofit.com.br/precos/) | Agenda, treinos, alunos, avaliações e comercial. Estúdio pequeno como público inicial |
| Nutricionista | R$ 59,90 | [WebDiet Premium, R$ 94,90](https://ajuda.webdiet.com.br/quais-os-valores-dos-planos-e-formas-de-pagamento) | Agenda, venda e entrega privada de ficha. A referência inclui ferramentas clínicas mais amplas |
| Influenciador digital | R$ 39,90 | [mLabs, R$ 49,90 por perfil no mensal](https://ajuda.mlabs.com.br/pt-BR/articles/5120283-como-funciona-a-assinatura-da-mlabs) | Links, ofertas e campanhas. A referência inclui gestão de redes sociais |
| Impressão 3D | R$ 59,90 | [Sistema3D, R$ 47](https://www.sistema3d.com.br/) e [MeuAssessor3D, R$ 49,90](https://meuassessor3d.com.br/) | Vitrine, orçamento, produção e insumos |

## Regra comercial e pontos de integração

Uma assinatura por loja. Com um ramo, vale o preço daquele ramo. Com dois ou mais, o servidor calcula o maior valor entre todos os ramos contratados. Por exemplo, Varejo + Impressão 3D + Aluguel resulta em R$ 79,90 por mês. Empates resultam no mesmo valor em cobrança única.

O painel **Plano → Simular mensalidade por ramo** usa a tabela proposta e permite comparar combinações. O seletor trabalha apenas no navegador.

O modelo atual tem um ramo principal por loja, módulos autorizados separadamente e assinatura vinculada ao plano. A geração do Pix calcula o valor no servidor. A confirmação manual atualiza assinatura e vencimento. A contratação de vários ramos exige uma seleção contratual própria, distinta do tema visual e do perfil principal. A cobrança deve congelar o conjunto de ramos e preço em centavos associado ao pagamento. A liberação precisa usar o conjunto confirmado e preservar acessos preexistentes até a data de vigência da mudança.

Regra aprovada: cobrar a nova seleção na próxima renovação, com vigência depois da confirmação. A migration prepara o agendamento e o vínculo do valor e dos ramos ao Pix da assinatura. A adesão por loja fica desabilitada por padrão. Antes de habilitar, integrar a seleção paga às permissões e às rotas habilitadas em conjunto, homologar cancelamento e pagamentos e definir a transição de acordos legados. A simulação não grava a seleção e não emite Pix.
