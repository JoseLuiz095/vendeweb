# Atendimento: leitor, cozinha e entregas

- **Estoque de produtos / por local:** use “Ler código” para fotografar um código em navegador compatível ou digitar/colar o código interno ou ID. Confirme a busca: não há baixa automática. O ajuste físico continua no formulário existente e a diferença aparece antes de definir. O local escolhido continua ativo.
- **Impressão 3D → Materiais:** localize filamento pelo SKU ou ID cadastrado. Não cria controle de carretéis individual.
- **Aluguel:** na busca da reserva ou na saída, leia/digite a identificação existente; confirme o código e prossiga pelo checklist e confirmação de saída originais. O leitor não confirma reserva, sinal, saída ou devolução.
- **Cozinha de Alimentação:** veja itens, adicionais, observações e o tempo desde recebimento do pedido. Na etapa pronto/expedição, marque itens já conferidos. Essa conferência é local à tela, não fica gravada no servidor e não substitui a confirmação de entrega/retirada.
- **Floricultura → Saídas do dia:** escolha hoje/atrasos ou sete dias e filtre por bairro, zona ou cidade. Veja a data, faixa de horário e região com destinatário e personalização. Pedidos futuros são apenas planejamento nesta lista; confirmação/tentativa mantém o fluxo atual dos pedidos de hoje/atrasados.

O leitor utiliza a API nativa BarcodeDetector, quando disponível (https://developer.mozilla.org/en-US/docs/Web/API/BarcodeDetector/detect). A foto é processada no aparelho, não enviada; leitura de nome/identificador não é uma movimentação. Em navegadores sem suporte, digite ou use leitor externo. Câmera física não homologada; reconhecimento simulado nos testes.

Comercial/cadastro: nenhuma mudança em oferta, planos e preços. Admin Master: mesmas permissões e métricas, sem novos dados. Não há migrations, novas rotas, dependências nem alterações no Pix manual.
