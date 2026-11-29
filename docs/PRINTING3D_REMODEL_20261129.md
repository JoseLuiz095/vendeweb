# Remodelação de impressão 3D — continuidade

## Objetivo e decisões

Atualizar o módulo existente do VendeWeb numa entrega integrada: catálogo, pedidos personalizados, orçamento, produção, filamentos e resultado gerencial. Referências escolhidas: Bambu Studio e MakerWorld. Cobrax excluído pelo usuário.

- Dois caminhos: comprar produtos cadastrados; solicitar projeto por arquivo ou imagem/descrição com IA.
- Custos configuráveis: gramas, tempo de máquina, energia, trabalho, acabamento, perdas, embalagem, taxas e margem.
- Revisão manual do lojista recomendada; automação opcional somente com base verificável para o cálculo.
- Pesquisar geração 3D gratuita, sem contratação de serviços pagos.
- Integração automática com Bambu desejável, sem impedir a entrega caso a complexidade seja alta.
- Mercado Pago integrado após concluir sua integração; Pix Copia e Cola com conferência manual permanece alternativa.
- Alimentação e seu Pix presencial não devem ser remodelados por esta tarefa.

## Implementado nesta branch

- Navegação por orçamentos, produção, materiais e compras; acesso ao catálogo existente.
- Contadores de fila e orçamentos pendentes, alerta de trabalhos com prazo ultrapassado.
- Planejamento agregado dos materiais de todos os trabalhos ativos. Conversão g/kg e ml/l, identificação de unidades incompatíveis e falta conjunta. Não reserva estoque.
- Importação do Bambu Studio também na ficha de orçamento, reaproveitando peso e horas por unidade a partir do lote.
- Preservação de materiais múltiplos quando a calculadora é aplicada ao orçamento; evita atribuir o peso total ao primeiro filamento mantendo os outros.
- Calculadora dividida em grupos de campos; alerta de preço abaixo dos custos informados.
- Solicitação pública em três etapas, validação de cada etapa e resumo antes de enviar.
- Instruções de uso Bambu Studio/MakerWorld e conferência de permissão comercial do modelo.
- Instrução do agente de IA restrita ao assunto impressão 3D.
- Remontagem do painel e formulário por loja, para não carregar rascunhos de outra loja.
- Testes de demanda agregada e correção do teste de importação para caminhos Windows com espaços.

## Pesquisa e viabilidade

| Referência | Uso e limite nesta atualização |
| --- | --- |
| [Bambu Studio](https://github.com/bambulab/BambuStudio) | Fluxo modelo → fatiamento → estimativas → preparação. O leitor próprio de metadados já existente foi reaproveitado. Nenhum código AGPL do fatiador foi incorporado ao SaaS. |
| [MakerWorld](https://makerworld.com/) | Referência e acesso aos modelos. Uso comercial depende da licença de cada modelo; não há download autenticado automático implementado. |
| [OpenBambuAPI](https://github.com/Doridian/OpenBambuAPI) | Documentação comunitária candidata para investigação futura, não um contrato de API oficial. Nenhum token, login ou conexão à impressora foi adicionado. |
| [Microsoft TRELLIS](https://github.com/microsoft/TRELLIS) | Código aberto para geração de geometria a partir de imagem, porém o README exige GPU NVIDIA com pelo menos 16 GB. Serviço de execução não disponível nesta instalação. Não equivale a geração hospedada gratuita. |

## Ainda necessário para fechar o escopo completo

| Entrega | Situação / próximo passo |
| --- | --- |
| Geração de arquivo 3D pela IA | Não implementada. Selecionar e executar um backend viável, verificar licença de código/pesos e capacidade de computação; validar geometria e escala. O agente atual produz briefing. |
| Orçamento automático configurável por lojista | Não implementado. Obter peso/tempo por fatiamento confiável no servidor, associar material e tabela da loja, versionar preço e regras, validar limites e encaminhar ausência de dados para revisão. |
| Mercado Pago em personalizados | Não implementado nesta branch. Reconciliar integração existente, confirmar pagamentos por fonte confiável e vincular pedido/projeto antes de liberar produção. |
| Receber impressões automaticamente da Bambu | Não implementado. Avaliar conector local/cloud com autorização e isolamento; importação de arquivo fatiado é a alternativa existente. |
| Catálogo redesenhado por completo | Não realizado nesta branch. Acesso e integração com o catálogo atual preservados. Ainda requer revisão de produto, personalização e descoberta do catálogo 3D. |
| Relatório de lucro realizado | Há custos e resultado estimados; não foi criado um demonstrativo que reúna todo consumo, despesas e taxas realizados por pedido. |

## Validação

- 14 testes locais aprovados: importação, custos/lucro, planejamento de materiais e handler público.
- TypeScript do conjunto de componentes alterados e dependências: aprovado com tsconfig.print-review.json local.
- Build Vite da prévia isolada: aprovado.
- Navegador conectado: bloqueio de etapa sem descrição; avanço até contato; envio fictício com confirmação; conferência visual do painel e formulário em 390 px, sem transbordamento horizontal.
- Não foi teste de pagamento, impressão física, IA real ou persistência no banco remoto.
- Typecheck global bloqueado pela ausência da dependência Fabric no cache local; os erros observados foram dos arquivos existentes do editor de cartaz.
- Execução automatizada do navegador bloqueada localmente por spawn EPERM. A verificação manual usou o navegador conectado. qa/printing3d-routine-check.mjs registra cenário para execução em ambiente com Playwright disponível.
- Nenhuma migration, alteração de RLS, deploy de função ou publicação em produção realizada.

## Próximo passo

Manter a PR em rascunho até revisar o conjunto, rodar CI completa e resolver as pendências acima dentro da mesma atualização. A remodelação completa não está concluída.
