# Fabrício Fitness — experiência premium

Classificação: `food` (vertical Fitness/Nutrição). A proposta aprovada foi adaptada aos fluxos e dados reais existentes, sem trocar bibliotecas ou introduzir novas dependências, migrations, serviços, RLS, autenticação, pagamentos ou alterações de plano.

## Orientações para atendimento

- Aluno: **Hoje → Preciso de ajuda**. Procure treino, agenda, alimentação, compras ou autorizações. A tela abre somente os módulos disponíveis para sua conta. O treino mostra próxima atividade, séries salvas, cronômetro circular e som/vibração opcionais; esses alertas não são garantidos com a tela bloqueada. O registro alimentar e de água continua local ao navegador, sem meta universal ou prescrição automática. Em Perfil e avisos, use frequências rápidas de lembrete (semanal, dias úteis ou diário) e confirme o salvamento; nada é agendado automaticamente.
- Personal/gestor: **Hoje → Sua próxima ação** prioriza pagamentos manuais, entregas e atendimentos. A busca de pessoas e fichas continua disponível pelo comando rápido. **Avaliações → Nova avaliação** apresenta a silhueta: toque na região ou no botão de texto, preencha o valor real, revise e salve. Selecionar outra região preserva os valores em rascunho; não faz cálculo nem diagnóstico. **Vendas e entregas** mantém o mesmo fluxo de contratação, Pix manual e acesso condicionado.
- Nutricionista: **Minha rotina → Preciso de ajuda → Preparar plano**. O editor mostra o resumo em tempo real; publicação segue revisão do CRN e autorização. Consultar **Assistente profissional** abre a ferramenta de IA existente, com perguntas gerais prontas para revisão; não informar dados pessoais nem pedir prescrição automatizada.
- Nos três perfis, o botão de aparência alterna o tema da área Fitness. O editor mantém a reordenação por toque/mouse e teclado: Espaço/Enter seleciona, setas escolhem posição, Espaço/Enter confirma, Escape cancela sem trocar a ordem. As animações são reduzidas de acordo com a preferência do sistema. O tema fica salvo no navegador, não altera a identidade da loja.

## Critérios de teste e publicação

- Abrir em draft; não marcar pronta para revisão antes de **Qualidade para revisão** verde no commit atual (docs/PADRAO_DE_QUALIDADE.md).
- Novos testes Premium com dados sintéticos: aluno e personal em 320/390/768/1366 px; nutricionista com rascunho e resumo. Capturas de aluno, personal, mapa de avaliação e nutrição para revisão visual; não atualizar referências compartilhadas automaticamente.
- Workflow Fitness individual journeys executa typecheck, reconciliação em banco isolado, jornadas, editor, documentos e build; workflow Padrão de qualidade executa comparativo visual da base, axe, Lighthouse e fluxos críticos. Preservar provas de cada resultado; se divergência visual intencional for capturada, revisar antes de incluir referência exata.
- Validar preview e loja piloto com perfis autorizados após aprovação. Não registrar dados reais em screenshots/traces. Não confundir preview/teste sintético com produção nem liberar conteúdo sem aprovação.
