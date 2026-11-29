# Cartazes: modelos de mercado e edição por toque

## Objetivo e escopo

Evolução do PR #280, integrado em `b4ba4b0775f010266704218eb7dd7eb07f636060`.
Classificação `shared_future`. Melhorar a arte impressa e simplificar o uso no celular.
Sem alterações em banco, serviços, permissões, preços, estoque ou payloads de pagamento.

## Reutilização efetiva

- Mantido Fabric.js 7.4.0 (MIT), já instalado, como motor de composição, edição e exportação. Sem novo SDK, serviço pago ou dependência.
- Adaptadas as composições `wineList` e `colourCards` do arquivo [food-menu.mjs do OpenTempl](https://github.com/noah-thing/opentempl/blob/015064f1005e63563f73ebe0dfbeb84d90439bcc/apps/editor/templates/vibes/food-menu.mjs), revisão fixada `015064f1005e63563f73ebe0dfbeb84d90439bcc`.
- Editorial reaproveita o papel creme, hierarquia tipográfica com serifa e cor de destaque do wineList. Blocos reaproveita o fundo escuro e a paleta dos painéis do colourCards (`#9CC9F2`, `#F0B84A`, `#F08A66`, `#A9D4A4`). A composição foi portada para o Fabric existente e adaptada a fotos reais, conteúdo variável e Pix, sem importar outro editor inteiro.
- Licença MIT do OpenTempl preservada em `public/licenses/opentempl.txt`. Nenhuma fotografia, textura, ilustração, fonte ou marca do projeto de referência foi importada. Fotos vêm do catálogo da loja. As fontes usadas são as já disponíveis no navegador (Georgia/Arial).
- [Polotno Studio](https://polotno.com/legal/studio-license) foi consultado como alternativa; seu Studio e SDK têm licenciamento separado. Não foi incorporado como dependência nem aberto um serviço externo para o lojista.

## Comportamento entregue

- Cinco modelos: novos Editorial e Blocos de cor, mantendo Vitrine, Lista e Econômico. Editorial é o padrão para novos rascunhos. Modelos anteriormente salvos continuam respeitados.
- Celular até 767 px: navegação Modelos / Ajustes / Produtos / Prévia. Um grupo de tarefas por vez, com acesso direto à prévia e retorno aos ajustes.
- Escolha de paleta por botões nomeados, distribuição em uma/duas colunas, enquadramento de foto e letra maior nos dois novos modelos. Campos continuam disponíveis para personalização.
- Controles de pelo menos 48 px no fluxo móvel; textos visíveis para subir/descer produtos. Selecionar/excluir da impressão continua independente do cadastro.
- Organização automática limpa apenas ajustes visuais livres, preservando opções e seleção. A edição livre é opcional, com botões para mover/redimensionar sem arrastar alças no celular.
- A4 vertical/horizontal, PNG e impressão/PDF de todas as páginas preservados. Nos novos modelos, QR unitário usa menos produtos por folha para manter espaço para foto e leitura.
- QR e valores continuam protegidos e reconstruídos com os dados atuais. Rascunhos contêm apenas aparência, seleção e transformações permitidas.
- Salvamento continua local neste navegador, isolado por loja/período; não sincroniza entre aparelhos. Fotos ausentes continuam explicitamente sinalizadas.

## Validação e continuidade

- `npm run typecheck`: aprovado.
- `npm run build`: aprovado; editor continua carregado sob demanda (~312 kB JS, ~98 kB gzip). Aviso pré-existente do visualizador Fitness acima de 500 kB permanece fora deste escopo.
- Playwright/Chromium: 18 cenários aprovados na rodada completa, cobrindo configuração por ramo, fechamento, retry, dois modos Pix, editor, rascunho, fotos ausentes, múltiplas páginas e experiência móvel. Seis cenários afetados foram repetidos após os ajustes de espaçamento e passaram.
- Acrescentado teste de nomes longos, preço com milhares e limites do QR em ambos os modelos/orientações/modos Pix. Detectou sobreposição no modo por unidade; reserva vertical corrigida. Teste novo e cenário de impressão repetidos com sucesso (2/2). Total de 19 cenários distintos verificados.
- Revisão visual de desktop e celular (320/390 px em emulação), Editorial, Blocos de cor e folha horizontal com QR por produto. Textos longos agora têm área própria, e legenda fica fora do QR.
- Detector visual executado uma vez; listras decorativas apontadas nas miniaturas foram removidas.
- Sem teste em aparelho físico, impressora física ou aplicativo bancário. O QR é gerado pela implementação existente, preservada. Conferência do recebedor antes de imprimir continua indicada no produto.
- Não houve alteração nem reaplicação de migration. Sem novo deploy de produção nesta etapa.
Integração e publicação em produção são estados separados da implementação e dos testes locais.
