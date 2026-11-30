# Fitness — compra, área do aluno e entrega guiada

## Estado desta proposta

Data: 30/11/2026. **Prévia aprovada pelo usuário; implementação autorizada.** O andamento e a validação desta entrega constam em `docs/entregas/20261130-fitness-compra-entrega.md`. A aprovação da remodelação anterior está preservada. O novo pedido amplia a jornada pública, o uso diário do aluno e a condução das vendas pelo lojista.

Base consultada: `origin/main` em `3b17505` (PR #288), com PRs #287 e #289 já incorporados. Nenhum PR aberto foi retornado na consulta desta rodada. O trabalho anterior foi preservado. Branch da proposta: `codex/proposta-fitness-cliente-pos-venda-20261130`.

Decisões confirmadas pelo usuário:

- Compras pelo site **e vendas presenciais/por outro canal**, registradas pelo lojista, devem conduzir à entrega.
- A mesma conta do piloto reúne lojista e personal. A infraestrutura deve permitir profissionais separados, sem conceder acesso administrativo ou financeiro automaticamente.
- Atendimento individual primeiro. O aluno informa cargas, repetições e percepção do treino.
- O lojista anexa o arquivo final da nutricionista externa, mantendo autoria e conteúdo. Não edita a prescrição em seu nome.
- Esta etapa não depende de Mercado Pago. A confirmação de recebimento é manual, com as proteções existentes.
- Vendas de produtos preservam pedidos, estoque, entrega/retirada e acesso próprios.

## Diagnóstico confirmado no código

| Ponto | Evidência consultada | Consequência |
| --- | --- | --- |
| A loja pública já apresenta ofertas de atendimento e produtos | `src/platform/FitnessCatalog.tsx` | Reorganizar a entrada entre comprar e usar o acompanhamento; não criar outro catálogo paralelo. |
| A compra Fitness exige identidade/autorização e já tem pedidos próprios, Pix manual e avisos | `src/platform/FitnessOfferCheckout.tsx` | Reutilizar contratos, estados e proteção contra duplicidade. O retorno da compra deve mostrar o próximo passo real. |
| O aluno já dispõe de início, treino, alimentação, evolução, agenda, compras e perfil | `src/pages/fitness/FitnessStudentWorkspace.tsx` | A lacuna principal é condução contextual. O início ainda privilegia atalhos gerais e a rota pode cair diretamente no treino. |
| O lojista já pode confirmar um recebimento manualmente | `src/fitness/FitnessOfficeContracts.tsx` | Caminho atual: **Contratações → Conferir recebimento**. Há conferência explícita do crédito e confirmação de segurança. O fluxo ainda não reúne preparação e atribuição da ficha personalizada nessa mesma contratação. |
| Pagamento e entrega têm estados distintos no servidor | `supabase/migrations/20261103164842_food_fitness_paid_appointments.sql`, `food_fitness_confirm_order_v1` | Ficha pronta vinculada à oferta pode receber atribuição derivada da compra. Personalizada/plano alimentar ficam em revisão; avaliação/consulta/combo podem exigir agenda. Não transformar todos os itens pagos em entrega concluída. |
| A confirmação manual verifica proprietário/admin, sessão e AAL2 | Mesma RPC | Menos navegação não autoriza remover MFA nem confirmar crédito por comprovante. |
| Existe editor por dias, modelos, aprovação e atribuição | `src/platform/FitnessWorkouts.tsx` e RPC `food_fitness_assign_workout` no baseline reconciliado | Reutilizar o editor e a estrutura A–G. Não foi comprovada uma transação completa que atualize a contratação personalizada junto com a versão/atribuição. Essa ligação precisa ser construída e validada. |
| Execução, descanso, séries e demonstrações já existem | `src/platform/FitnessWorkoutSession.tsx` | Reorganizar e reaproveitar o player e a persistência existente. A demonstração local da prévia não substitui testes reais de retomada. |
| Entrega externa de nutrição já tem original privado, versões e aceite | `src/fitness/FitnessNutritionDocuments.tsx`, migração `20261130014557_food_fitness_external_nutrition_documents.sql` | Apresentar melhor o original e a autoria. Não habilitar o módulo clínico de nutrição apenas para anexar arquivos. |
| O painel já resume pendências de pagamento e entrega | `src/fitness/FitnessOffice.tsx` | A próxima melhoria é abrir a tarefa com pessoa, contratação e ação corretas, em vez de exigir que o lojista encontre cada recurso. |

Código existente não comprova por si só o funcionamento de todos os cenários em produção. Esta rodada analisou os caminhos diretamente relacionados; não refez uma auditoria de todos os ramos nem do projeto Academia.

## Experiência proposta

### Comprar e usar são entradas claras

A loja pública apresenta ofertas, responsável, conteúdo incluído e condições de entrega. O botão **Minha área / Já sou aluno** abre o acompanhamento. A compra e o primeiro acesso devem preservar o processo de identidade e vínculo existente; o protótipo usa uma conta fictícia, sem propor substituir a autenticação real.

O início do aluno mostra sua situação real: compra aguardando conferência, conteúdo em preparação ou ficha disponível. Quando já houver ficha anterior válida, uma nova compra pendente não deverá esconder o acesso existente. O protótipo mostra apenas uma compra para demonstrar a sequência.

Navegação diária: **Hoje, Treino, Alimentação, Evolução, Mais**. Agenda, compras, avisos, preferências e autorizações ficam em Mais, sem sumir do sistema. Exibir somente áreas e dados efetivamente disponíveis/autorizados.

O treino privilegia demonstração, séries/repetições/descanso e uma ação principal. Detalhes da orientação ficam acessíveis. Cronômetros de execução e descanso são separados; salvar uma série conduz ao descanso. Preservar retomada, próxima série/exercício, finalização e histórico do player existente. Letras A–G continuam representando os dias da ficha, sem conversão automática para dias da semana.

Nutrição no piloto mostra o original destinado à pessoa, autora informada, versão e aceite. Cards de refeições estruturadas continuam condicionados à profissional e ao conteúdo clínico autorizado; não serão inferidos de um PDF. Evolução usa registros e avaliações liberadas, sem diagnóstico ou aumento automático de carga.

### A venda conduz o lojista

**Hoje → contratação da pessoa → próxima ação.** Manter pagamento, conteúdo e acesso em situações independentes.

| Situação do dia a dia | Condução proposta | Reuso / lacuna |
| --- | --- | --- |
| Cliente compra pelo site | Pedido próprio e andamento visível; entra na fila de recebimentos da loja | Reutilizar checkout, pedidos e avisos existentes. |
| Venda presencial ou por outro canal, aluno já vinculado | Registrar pessoa e oferta, depois conferir recebimento e seguir a mesma entrega | Criar operação administrativa autorizada; não usar token ou RPC de compra do aluno em nome dele. |
| Pessoa ainda sem conta/vínculo | Rascunho de venda e orientação de entrada; sem ficha liberada nem autorização criada pela loja | Novo vínculo seguro entre rascunho e identidade confirmada. Formato do convite precisa ser validado com os contratos atuais antes da implementação. |
| Ficha pronta, aprovada e vinculada à oferta | Conferência manual pode concluir a entrega derivada dessa compra | Preservar condições da RPC, destinatário, preço e versão. Não generalizar a qualquer arquivo/modelo. |
| Ficha personalizada paga | Próxima ação: preparar ou escolher ficha própria, revisar para a pessoa e disponibilizar a versão | Reutilizar biblioteca/editor; construir ligação transacional contratação–versão–atribuição. |
| Rascunho salvo ou aprovado, ainda sem atribuição | Continua indisponível ao aluno; a tela informa que falta entregar | Manter etapas e versões distintas. Selecionar modelo aprovado não substitui a revisão contextual proposta. |
| Ficha da nutricionista recebida | Escolher pessoa e anexar original, com autoria informada; aluno aceita antes de abrir | Reutilizar armazenamento privado e RPCs existentes. Preservar versões e revogação de consultas futuras. |
| Aluno troca de aparelho | Abrir tarefa de sessão com orientação; revogação continua autenticada e não vira compartilhamento de senha | Reusar controle de sessão, sem liberar dados apenas por link. |
| Aluno termina uma série ou pede orientação | Registrar carga, repetições e percepção, iniciar descanso e permitir retorno do profissional autorizado | Reutilizar séries, histórico, timers e acompanhamento. Avisos conforme preferências e integrações reais. |
| Corrigir ficha já entregue | Nova versão revisada, preservando histórico; informar qual versão permanece ativa | Validar relacionamento de versão e atribuição; evitar sobrescrita clínica. |
| Cancelamento, estorno ou outra compra válida | Mostrar impacto antes da ação; revogar somente o acesso derivado da origem afetada | Preservar regras existentes de reembolso e outras origens válidas. A prévia não executa reembolso. |
| Consulta, avaliação ou combo | Conduzir à etapa adequada de agenda/entrega, respeitando os estados existentes | Não aplicar automaticamente a regra de ficha pronta a todos os serviços. |

O rascunho para pessoa sem vínculo é uma alternativa apresentada na prévia, não uma restrição definitiva de negócio sobre registrar crédito já recebido. Na implementação, conciliar recebimento e identidade sem exigir acesso prévio ao conteúdo; se o contrato atual exigir uma escolha com impacto financeiro, consultar o usuário antes de fixá-la.

## Recursos e referências

| Recurso | Uso e licença/condição | Decisão / esforço esperado |
| --- | --- | --- |
| Componentes nativos React/CSS, Lucide e rotas atuais | Mesmas dependências do projeto; verificar avisos em suas versões instaladas | Reutilizar; sem biblioteca nova só para transições. Baixo esforço visual, médio para coordenar estados. |
| Editor, biblioteca, player, timers e gráficos existentes | Código já adotado no VendeWeb | Adaptar composição e destinos contextuais. Médio; depende das permissões e do contrato de entrega. |
| Entrega externa de nutrição existente | Arquivo original privado, versões e aceite; não é prescrição do lojista | Reutilizar. Baixo a médio para melhorar apresentação e atalhos, sem migrar originais. |
| RepDB já incorporado | Exige atribuição visível e condições de `LICENSE-DATA.txt`/`ATTRIBUTION.md`; conferir `docs/fitness-media-licensing.md` | Reutilizar as duas poses locais de rosca martelo na prévia, com crédito. Não chamar essas poses de vídeo. Nenhuma dependência/serviço externo novo. |
| Desk Break já incorporado | MIT; atribuições documentadas no projeto | Manter suporte existente a demonstrações 3D quando apropriado. Não carregar modelos pesados para vender uma ficha. |
| MFIT, acesso do aluno e pagamento ao personal | Referência comercial; sem copiar código, UI, imagens ou textos | Separação entre acesso e pagamento orienta a jornada, sem presumir integração equivalente. |
| Nutrium, aplicativo do cliente | Referência comercial; sem reutilização de material protegido | Entrega ao cliente conforme funções liberadas pelo profissional, arquivos e acompanhamento. Não habilitar função clínica automaticamente. |

Fontes comerciais oficiais consultadas:

- https://ajuda.mfitpersonal.com.br/ajuda/professor/acesso-ao-app/como-meu-aluno-acessa-o-treino-no-app-da-mfit/
- https://ajuda.mfitpersonal.com.br/ajuda/aluno/como-pagar-o-personal-pelo-app-da-mfit/
- https://help.nutrium.com/pt-BR/articles/3372169-quais-sao-as-funcionalidades-do-aplicativo-movel-disponiveis-para-os-meus-clientes

A investigação desta rodada não justificou adicionar um sistema externo. O esforço principal é orquestrar recursos já presentes. A venda assistida e a entrega transacional exigem maior cuidado que a camada visual; detalhar estimativa após aprovação e revisão dos contratos envolvidos. Sem novo custo de serviço na proposta; custos existentes de hospedagem/armazenamento permanecem variáveis conforme uso.

## Segurança e implementação após aprovação

- Validar no servidor loja, papel, sessão, identidade e consentimento por finalidade. O administrador não herda autorização clínica de personal/nutricionista.
- Nova operação de venda assistida deve ser administrativa, idempotente e auditável, com preço/origem registrados. Não criar autorização, senha ou atendimento em nome do aluno.
- Entrega personalizada deve conferir recebimento, revisão válida, destinatário, versão e autorização, com consistência entre pedido, atribuição e aviso. Repetição, falha parcial ou clique duplicado não pode liberar outra ficha nem duplicar recebimento.
- Revalidar acesso a cada leitura/mutação. Ocultar botão não é controle de segurança. Reembolso respeita outras compras/atribuições válidas.
- Não somar novamente o pagamento Fitness no financeiro geral. Manter produtos fora do caminho de serviços e testar os demais ramos.
- Preservar preferências de acessibilidade. Transições curtas, referência pausável e movimento reduzido; alerta de descanso sem flashes ou acionamento automático da lanterna.
- A confirmação de segurança permanece exigida nas operações protegidas. A simplificação reduz busca e navegação, não os controles de identidade.
- Nenhuma migração nova foi aplicada nesta rodada. A divergência histórica do banco continua impedindo `db push` ou reaplicação indiscriminada de migrations.

## Prévia e verificação desta rodada

Prévia interativa com dados fictícios, três perspectivas e fluxo compartilhado: loja, aluno e lojista. Valores R$ 79/R$ 149 e ficha de demonstração são ilustrativos, sem cobrança, dados clínicos reais, autenticação, convite, notificação ou liberação real.

**12 grupos de verificações locais de DOM/interação passaram**, sem erro de execução: entrada e consentimento; bloqueio antes da entrega; conferência de crédito; ficha pronta; personalizada; aprovação distinta da atribuição; tentativa de contornar revisão; venda assistida; pessoa sem vínculo; aceite/revogação do arquivo; cronômetros; validação de registros e movimento reduzido. Prévia com cerca de 98 KB e sem chamadas de rede. Não são testes do aplicativo, navegador real, banco, isolamento multi-tenant ou produção.

O layout foi escrito para reordenar componentes em celular e computador, com áreas opacas e tema claro/escuro. Não foi possível comprovar renderização real nesta rodada; há verificações de CSS/estrutura e interações locais, sem alegação de homologação visual em navegador. Após aprovação, validar 320/390/768/1366 px, navegação por teclado e movimento reduzido, além dos testes de contratos e loja piloto.

Aprovação recebida. Próximo passo: concluir a validação e a publicação do conjunto aprovado em branch própria, executar os testes pertinentes, abrir PR e comprovar a versão implantada na loja piloto. Não confundir essa proposta com a remodelação anterior já entregue.
