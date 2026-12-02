# Atendimento VendeWeb

## Começar

1. No painel, abra **Atendimento → Guia e links**. Copie o link do canal onde o cliente começou a conversa.
2. Use o link na resposta automática do seu WhatsApp ou Instagram. O cliente abre o chat da loja na vitrine e pode escolher seguir direto pelo catálogo.
3. Em **Conhecimento da loja**, escreva orientações aprovadas. Marque políticas que podem ser apresentadas como públicas. Mantenha instruções operacionais da equipe como internas.
4. Na caixa de entrada, abra a conversa e selecione **Assumir atendimento**. A automação pausa. Ao terminar, devolva ao automático ou encerre.

## Compra e suporte

O cliente pode buscar pelo nome e adicionar produtos simples sem estoque controlado ao carrinho dentro do chat. Produtos com adicionais, encomenda ou estoque controlado seguem para a tela do produto, preservando a seleção de retirada. O checkout revisa os dados e registra o pedido apenas depois da confirmação. Para atendimento pós-venda, use o link privado do pedido. A equipe nunca deve pedir senha, código bancário ou dados de cartão na conversa.

| Ramo | Para onde encaminhar |
| --- | --- |
| Alimentação e confeitaria | Produto, adicionais, prazo e ponto de retirada. Confira o saldo apenas do ponto selecionado. |
| Comércio e floricultura | Produto, opções e entrega da loja. |
| Impressão 3D | Personalizados, orçamento e prazo da oficina. |
| Serviços e locação | Oferta, período, agenda e confirmação de sinal, se configurada. |
| Fitness, personal e nutrição | Oferta publicada, agendamento e área autenticada do aluno. O responsável libera a ficha. |

## Atualizar o guia a cada PR

Quando um PR alterar um fluxo que o atendimento usa, inclua na descrição:

- Fluxo e ramos afetados.
- Como orientar o cliente, com os nomes atuais das telas e ações.
- Exceções e momento de encaminhar para um humano.
- Evidência de teste e condição de ativação em produção.

Atualize o guia da equipe em `src/support/SupportGuide.tsx` quando a orientação padrão mudar. Registre as mudanças específicas da loja na base revisada do próprio painel. A documentação interna não deve conter dados de clientes, credenciais ou números de pedidos reais.
