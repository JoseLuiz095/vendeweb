# Oficina 3D — importação assistida e cálculo revisável

## Estado e escopo

Base consultada: main `4d1dbe887ad8d0477e927a6b8b758760507efb51`, 01/12/2026. Implementação em branch própria, sem sobrescrever os checkouts anteriores. Arquitetura confirmada: React 19, Vite 8 e Supabase; funcionalidade `shared_future`, com seleção explícita de impressão 3D. Não é uma migração para Next.js. Antes do envio, as mudanças concorrentes de navegação da main `81a95fd20ade723b7d3e7810b2fa452ede4f34df` foram preservadas; PR #298 sem conflitos nessa base.

O pedido de evolução completa foi investigado nas áreas existentes. Esta entrega aprimora importação, revisão comercial, precificação e integridade de arquivos; não comprova toda a operação em produção nem implementa uma API MakerWorld inexistente/não autorizada.

| Área | Já existia na base | Alteração desta entrega |
| --- | --- | --- |
| Oficina/início | Atalhos, indicadores e próximos trabalhos | Preservado |
| Catálogo | Fotos, categorias, peças prontas/encomenda, preço e publicação | Importação assistida, rascunho oculto, origem/licença e revisão; corrigido payload da edição rápida de preço para preservar a promoção |
| Orçamentos | Contato, anexos privados, previsão, cálculo e aprovação | Dados ausentes explícitos; troca de quantidade invalida cálculo anterior |
| Calculadora | Material, energia, máquina, trabalho, acabamento, perdas, embalagem, taxas, impostos, margem | Importar mesa, ratear quantidade, preço do rolo/peso líquido, custo médio do estoque, origem dos dados e revisão obrigatória |
| Produção | Preparar/iniciar, resultado, consumo, correção, histórico, repetição/falha | Custo desconhecido exige preenchimento, sem tratar associação ausente como custo conhecido |
| Materiais/compras | Demanda agregada, falta, saldo, custo médio, reposição/recebimento | Preservado, reaproveitado na calculadora |
| Financeiro | Caixa realizado/pendente, lançamentos e resultado estimado | Preservado; estimativa de preço não é lucro realizado |
| Cliente | Compra de catálogo e solicitação de projeto em etapas | Preservado; orçamento continua sujeito à revisão do lojista |

## MakerWorld: decisão e limite

Não foi localizada documentação oficial pública que autorize OAuth, pesquisa, filtros e download para esta integração. Isso não prova ausência de uma parceria privada. Os termos oficiais `/en/user-agreement` e `/commercial-license-membership-agreement` retornaram 402 na consulta; seu texto vigente completo não pôde ser verificado. Não foram usados endpoints reversos, cookies, senhas, scraping ou tokens de outro aplicativo.

A solução implementada é **importação assistida**: galeria/pesquisa no próprio MakerWorld → link do modelo → arquivo autorizado para leitura local de metadados → nome/descrição próprios → preço inicial revisável → rascunho oculto → fotos próprias/autorizadas e revisão comercial → publicação pelo fluxo existente.

- O sistema não conecta conta MakerWorld, não oferece galeria ao vivo interna e não verifica uma assinatura comercial no provedor.
- A permissão é uma declaração do lojista, com criador, licença, link da autorização e data da revisão. Desconhecida/proibida bloqueia publicação; revogar a declaração oculta o produto na mesma transação.
- Trocar nome/fotos não autoriza comercialização. Condições, atribuição e validade da licença/assinatura precisam ser conferidas pelo lojista; não há monitoramento automático de vencimento.
- Os arquivos são analisados localmente. No rascunho importado ficam origem, hash/mesa e metadados/snapshot de custo; o arquivo 3D não é arquivado por essa ação. Anexos privados de orçamento continuam no fluxo existente.
- O rascunho sem preço fica oculto e exige a declaração de revisão de preço antes de publicar. Zero de armazenamento não é apresentado como orçamento calculado.
- O bloqueio no PostgreSQL protege a edição rápida e a ficha completa dos produtos registrados por esse fluxo. Produtos legados e criações manuais continuam com as regras existentes; o sistema não reconhece autoria/licença de um modelo criado manualmente por similaridade.
- `own_images` e `price_reviewed` são declarações do lojista, não uma certificação automática ou revisão vinculada a cada versão futura das imagens/preço.

## Formatos e confiabilidade

| Arquivo | Dados aproveitados | Limite |
| --- | --- | --- |
| 3MF fatiado Bambu/Orca | Mesa selecionada, peso/tempo previstos, impressora e filamentos quando informados | Perfil/quantidade precisam corresponder ao trabalho; não somar total da mesa e seus filamentos |
| 3MF sem fatiamento | Pode conter geometria/configurações | Ausência de `slice_info.config` informa a necessidade de fatiar; não inventa peso/tempo |
| G-code | Comentários reconhecidos Bambu/Orca/Prusa; Cura TIME e peso explicitamente em gramas | Nunca executa comandos; comprimento de filamento não é convertido em peso sem base |
| STL | Prévia existente e dimensões | Geometria não determina preenchimento, suportes, purga ou tempo |
| OBJ | Anexo de projeto existente | Não possui automação confiável de peso/tempo nesta entrega |
| Imagem/PDF | Briefing/anexos existentes | Não são arquivo fatiado nem comprovam massa ou tempo |

Peso, tempo e custo do filamento ausentes impedem aplicar o cálculo até preenchimento revisado. Custos da loja têm prioridade; os valores genéricos continuam identificados como exemplos. Não foi encontrada uma tarifa universal confiável que substitua custos particulares da loja. A fórmula existente foi preservada, sem apresentar uma estimativa aproximada como cobrança automática.

A leitura ZIP tem limites de arquivo, diretório e expansão, valida CRC e detecta tamanho expandido adulterado. A revisão corrigiu um caso de truncamento que aceitava o CRC de um prefixo. G-code inválido não vira zero e mantém os slots de materiais separados. Divergência entre soma de filamentos e total exige revisão no fatiador antes da aplicação automática.

O fatiador STL experimental já estava na base, desligado por padrão. Não foi ativado: perfis/paridade e obrigações AGPL precisam de revisão própria. A importação condicional evita empacotá-lo no build padrão.

## Referências consultadas

| Fonte primária | Uso/decisão |
| --- | --- |
| [MakerWorld/Bambu — Commercial License Membership](https://blog.bambulab.com/empowering-our-creators-with-new-commercial-license-membership/) | Venda de impressões físicas depende dos termos de cada criador; manter evidência e revisão |
| [Bambu Studio](https://github.com/bambulab/BambuStudio) e [formato/metadados](https://github.com/bambulab/BambuStudio/blob/master/src/libslic3r/Format/bbs_3mf.cpp) | Referência do arquivo fatiado. Projeto ativo AGPL; nenhum código do fatiador incorporado |
| [PrusaSlicer](https://github.com/prusa3d/PrusaSlicer), [OrcaSlicer](https://github.com/OrcaSlicer/OrcaSlicer) | Fatiadores nativos ativos AGPL. Importar resultados; processamento remoto exigiria perfis, isolamento e infraestrutura adicional |
| [Three.js STLLoader](https://threejs.org/docs/pages/STLLoader.html) | MIT, já utilizado. Reaproveitar visualização sem nova dependência |
| [3MF Consortium](https://3mf.io/spec/) / [lib3mf](https://github.com/3MFConsortium/lib3mf) | Especificação/SDK BSD-2-Clause; não adicionar infraestrutura nativa para simples leitura de metadados |
| [fflate releases](https://github.com/101arrowz/fflate/releases) | MIT; 0.8.3 corrige ZIP64. O leitor desta entrega não usa extração ZIP64 genérica; lê entrada específica com saída limitada |
| [Spoolman](https://github.com/Donkie/Spoolman) | MIT, gestão de bobinas auto-hospedada; não instalar segundo estoque concorrente. Sincronização exigiria operação/backup |
| [SimplyPrint — fila](https://simplyprint.io/features/print-queue) | Referência comercial para priorizar fila e impedimentos; não contratar nova assinatura |
| [Printago — materiais](https://docs.printago.io/docs/printing/materials/material-usage) | Referência para separar previsão, confirmação e dados desconhecidos por tentativa |
| [Three Slicer](https://github.com/kimgh06/Three_Slicer), [licenciamento](https://slicer.kimgh06.com/license) | Dependência experimental preexistente 0.4.5, AGPL-3.0-or-later. Não ativada nem considerada alternativa gratuita sem obrigações |
| [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) | Exemplos de permissões diferentes; não converter licença desconhecida em autorização comercial |

Nenhuma dependência nova, assinatura, GPU, ponte de impressora ou serviço de fatiamento foi adicionado. Não há avaliação de CVEs de toda a árvore npm; não afirmar uma auditoria completa de dependências.

## Validação realizada

- 10 testes do importador/custos, 3 testes de preparação de custos, 4 de planejamento, 4 da oficina e 6 do handler público: aprovados localmente.
- PostgreSQL/PGlite descartável: 23 verificações novas de importação/licença, atomicidade, reenvio, imagem, RLS/tenant, ramo/módulo; 74 verificações existentes de produção/consumo: aprovadas.
- Regressão: carrinho/disponibilidade (20 verificações), fluxo crítico (122) e contratos de ramos: aprovados.
- Build Vite completo e build da prévia com componentes reais/fixtures: aprovados, modo experimental desligado.
- Typecheck global: limitado à dependência preexistente `three-slicer/client`, ausente no cache local; os erros reportados restantes são dessa dependência e de seus callbacks. Na CI, `npm ci`, TypeScript global e build completo foram aprovados no commit de código `af1c42881681b546306e013aa51952e2509a9a43`.
- Playwright local: 7 cenários novos tentados, interrompidos antes da navegação porque o executável Chromium não está instalado. Não são 7 testes de funcionalidade reprovados.
- Navegador conectado: não concluiu abertura da prévia. A revisão automática de permissões falhou internamente na recuperação da sessão. A revisão manual continua não comprovada. A prévia entregue é HTML interativo com fixtures; não é uma captura da loja publicada.
- CI GitHub Actions: **21/21 cenários de interface aprovados**, sendo 13 existentes e 8 novos. Cobrem 320/390/768/1366 px, dados insuficientes, domínio inválido, licença não confirmada, preço excessivo, rateio, erros, ausência de aplicação de custo sem revisão e preservação do catálogo de outro ramo. As primeiras rodadas expuseram seletores ambíguos e a navegação agora recolhida; foram corrigidos sem remover os cenários. Evidência: https://github.com/JoseLuiz095/vendeweb/actions/runs/46677374129 . São testes com backend simulado; não comprovam a jornada inteira na loja real.

## Banco remoto e publicação

Estrutura aditiva aplicada no projeto VendeWeb `elttryavkeartoxgdgse` pela operação nativa de migration, versão retornada `20261201150206`. Essa versão foi espelhada no arquivo de migration do repositório. Não executar `db push` amplo sobre o projeto compartilhado.

Confirmados após aplicação: RLS habilitado; anônimo sem leitura da origem e sem execução da RPC; autenticado sem escrita direta na tabela; wrapper público SECURITY INVOKER. Mantidos 52 produtos, 0 lotes e 0 consumos; a tabela nova começa com 0 registros. A consulta de segurança não apontou o recurso novo entre os achados retornados; já existiam avisos no projeto compartilhado, fora deste escopo. Isso não equivale a declarar o banco inteiro livre de problemas.

Teste transacional adicional no Supabase real: RPC autenticada criou rascunho oculto, reconheceu reenvio e bloqueou publicação sem permissão. Todo o teste foi revertido com ROLLBACK; permaneceram 52 produtos, 0 origens, 0 lotes e 0 consumos. Isso não substitui login e jornada pela interface real.

Frontend permanece na PR #298, em rascunho para revisão visual, sem merge/publicação nesta entrega. CI de impressão 3D aprovada. Não declarar esta entrega publicada integralmente ou homologada na loja apenas pelo build/banco.

## Continuidade e próximos passos

1. Revisar a prévia antes do merge/publicação do frontend. CI de impressão 3D aprovada; não habilitar o fatiador experimental como atalho para automação não validada.
2. Revisar a prévia `Preview_Oficina3D.html`, gerada por `node scripts/build-printing3d-review-preview.mjs`, com dados fictícios. Ela contém os componentes atuais e opções de largura; não grava na loja.
3. Validar um `.gcode.3mf` real, conferindo mesa, quantidade, configuração, cores, purga, peso e tempo no Bambu Studio. Os testes atuais usam arquivos sintéticos.
4. Validar a jornada remota completa com um projeto autorizado e fotos próprias: importar oculto → revisar ficha/licença/preço → publicar → orçamento → produção → confirmar consumo uma vez.
5. Conexão/galeria MakerWorld interna depende de documentação ou autorização oficial. Nenhuma senha MakerWorld é necessária para a alternativa entregue.
6. Deixar o frontend em revisão enquanto faltar aprovação visual e homologação com arquivo real. Reversão: ocultar rascunhos importados e reverter frontend, preservando tabela, origens e histórico; não excluir dados nem desfazer schema destrutivamente.
