# Venda presencial — fotos, edição e operação visual

Base: main 260c0ed. Escopo shared_future: melhorar a apresentação e a rotina existentes; preservar preços congelados, regras de estoque, Pix, autorização e RPCs. Entrega em PR, sem merge/deploy nesta rodada.

## Requisitos

- Fotos reais do catálogo no material e nas contagens.
- Arte pronta para imprimir, com modelos, textos, cores, ordem e composição ajustáveis.
- Reutilizar ferramenta existente do GitHub; não reimplementar seleção, arraste, redimensionamento ou edição de texto.
- Fluxo operacional mais rápido: identificar períodos abertos, produtos por foto, etapas e recebimentos com hierarquia visual.
- Persistir ajustes visuais no navegador por loja/período, sem alterar catálogo, preços ou dados financeiros.

## Pesquisa e decisão

- Fabric.js, https://github.com/fabricjs/fabric.js — motor MIT, pacote 7.4.0 fixado. Fornece canvas interativo, seleção, transformações, Textbox, imagens, JSON e exportação. A integração React segue o ciclo de vida do canvas; não requer serviço pago.
- Vue Fabric Editor, https://github.com/ikuaitu/vue-fabric-editor — editor MIT pronto, referência de ferramentas e composição. Aplicação Vue; importar o aplicativo completo no VendeWeb React adicionaria uma segunda interface/framework. Reutiliza-se o motor Fabric que ele usa, sem copiar componentes Vue ou contratar a edição comercial.
- React Design Editor (forks de Dany Boza) — referência de camadas/edição; evitado importar aplicativo completo e integrações de terceiros. Somente fotos já existentes do lojista.

A adaptação necessária é montar os dados do período em modelos visuais e oferecer controles em português. Manipulação do canvas e exportação pertencem ao Fabric. QR Code e valores continuam gerados pelo código existente e ficam protegidos da edição visual.

## Progresso e validação

Implementado sobre o fluxo publicado:

- Fabric.js 7.4.0 fixado no package/lockfile e licença disponibilizada em `public/licenses/fabric.txt`.
- Modelos vitrine, lista e econômico, orientação A4 vertical/horizontal, colunas, cores, textos, logo, foto inteira/preenchimento, seleção e ordem dos produtos.
- Imagens vêm de `Product.imageUrl`, já resolvida pelo catálogo existente. Sem foto cadastrada ou falha de carregamento, a arte mostra indicação honesta e aviso; não inventa foto de produto.
- Prévia automática, editor Fabric com arraste/alças/edição de texto e campos acessíveis de posição, escala, fonte e cor. Preços e QR Code não são selecionáveis/editáveis e voltam ao topo da composição na exportação.
- Rascunho por loja/período e aparência padrão para novos períodos da loja, guardados somente neste navegador. Não sincroniza entre dispositivos.
- PNG por página e impressão/PDF com todas as páginas, dimensão A4 correta e QR gerado novamente a partir do Pix atual da loja. Rascunhos guardam apenas aparência e transformações; não substituem preço ou payload Pix.
- Períodos em andamento separados do histórico, busca por nome, fotos nas quantidades e conferência, botões de quantidade e preenchimento opcional de sobras com zero (somente rascunho; fechamento segue exigindo revisão).
- Motor/editor carregado sob demanda ao abrir Material para o ponto. Sem serviços pagos, mudanças em Supabase, serviços de API, Auth/MFA ou regras de preço/estoque.

### Verificação

- TypeScript e build de produção aprovados. O chunk do editor fica separado (cerca de 95 kB gzip na compilação local).
- 51 verificações locais de banco e 3 testes de Pix aprovados; 122 verificações de fluxo crítico aprovadas. Não houve teste de pagamento real.
- 15 testes de interface aprovados com API fictícia: preservação do fluxo publicado em 320/390/768/1366 px, fotos, modelos, orientação, edição/restauração do rascunho, proteção dos elementos financeiros, falha de foto, múltiplas páginas e impressão.
- Revisão visual desktop/mobile e detector mecânico executados. Miniaturas de modelos representam a própria estrutura da folha; fotos usadas nos testes são fixtures locais, não consultas a dados privados.

### Próximos passos

Entregar a PR para revisão e integração. Nenhuma publicação de produção ou alteração no banco nesta rodada. Modelos e ajustes são locais ao navegador; a chave Pix continua a da configuração vigente da loja.
