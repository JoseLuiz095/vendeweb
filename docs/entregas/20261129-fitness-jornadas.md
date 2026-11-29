# Fitness e Nutrição — jornadas individuais

Proposta visual aprovada e produção autorizada pelo usuário em 29/11/2026. Classificação: `shared_future`, restrita ao segmento Fitness. Atendimento individual primeiro; aluno registra cargas, repetições e percepção. Sem turmas, fotos corporais enviadas pelo aluno ou protocolos clínicos automáticos.

## Implementação

- Navegação administrativa por área, mantendo formulários montados para não perder rascunhos ao alternar áreas. Ficha, aprovação, atribuição e oferta continuam distintas.
- Aluno: treino, alimentação, evolução/avaliações, agenda, compras e perfil; módulos consultados no servidor. A sessão do aluno continua separada da administração.
- Séries e sessões persistidas no schema privado: início/retomada, carga opcional, repetições, percepção, desfazer e conclusão. Snapshot da prescrição sem notas privadas. Uma sessão ativa por aluno/loja/ficha/dia; retry não duplica série e payload divergente exige desfazer antes de corrigir. Cronômetros continuam locais.
- Evolução a partir dos registros reais, gráfico de carga com valores e histórico de séries; revisão pelo responsável sem alterar prescrição.
- Avaliações personalizadas por profissional, sem fórmulas presumidas. Rascunho privado; resultado liberado preservado. Para corrigir uma versão já liberada, criar nova avaliação.
- Acesso profissional por e-mail e senha confirmados, com CAPTCHA e segundo fator quando configurado; mantém entrada por link caso haja serviço de e-mail configurado.
- Portal profissional reutiliza editores de treino e alimentação, acompanhamento e agenda própria. Verifica segmento e capacidade antes de montar o atendimento Fitness; outros ramos preservam o portal anterior.
- Nutrição: edição por refeição e prévia do aluno. CRN e consentimento permanecem exigidos. Sem concessão clínica por papel administrativo.
- Biblioteca: os 105 nomes revisados em português aparecem primeiro; 596 nomes em espanhol continuam disponíveis em opção identificada. Não foi declarada tradução ou revisão biomecânica integral desses 596 exercícios.

## Banco e segurança

Migração incremental `20261129194134_food_fitness_individual_journeys.sql`: três tabelas privadas com RLS e sem acesso direto de `anon`/`authenticated`; funções públicas validam sessão viva, módulo, ramo, atribuição e consentimento. Funções auxiliares privadas sem EXECUTE público. Sem substituição de funções antigas, reativação da Academia ou alterações de dados reais preexistentes.

O histórico de migrations remoto não corresponde integralmente aos nomes locais. A inspeção confirmou os contratos necessários no banco VendeWeb. Não executar `db push` nem reaplicar reconciliação antiga. Alterações novas exigem revisão do diff e homologação antes de publicar a interface.

## Validação e publicação

Verificações locais executadas: TypeScript, build, suites Fitness de reconciliação e acesso/pagamentos, workers existentes e segmentos. O novo teste de jornadas cobre retomada, retry, rejeição de dados alterados, limites da ficha, isolamento, revisão profissional, imutabilidade, CRN/CREF, revogação e proibição de leitura direta.

E2E local limitado pelo Chromium/sockets do executor; a CI de jornadas executa o portal completo e o editor em navegador. Produção, SHA do merge, migration aplicada e verificações reais devem ser registrados abaixo após confirmação. Não tratar build local como publicação.

Checkpoint após publicação do banco: CI em revisão no PR #283, merge/deploy e conferência final da interface pendentes. O resultado final será registrado no corpo do PR https://github.com/JoseLuiz095/vendeweb/pull/283. Não foram criadas contas, compras, agendamentos ou consentimentos reais para fingir homologação financeira ou clínica. Vibração física, tela bloqueada e primeiro acesso de aluno dependem de validação com identidade/aparelho adequados.

## Banco publicado

Migração aplicada em 29/11/2026, registro remoto `20261129194134 / food_fitness_individual_journeys`. Arquivo local alinhado ao registro, sem alteração de SQL. Conferência: três tabelas privadas com RLS, sem SELECT direto para anon/authenticated; nove RPCs novas negam execução anônima; os quatro helpers privados não permitem EXECUTE de anon/authenticated. Tabelas novas vazias, sem registros de alunos ou avaliações criados. Advisors: avisos informativos esperados para tabelas privadas sem políticas (acesso direto revogado) e RPC SECURITY DEFINER intencional, com guardas testados; sem alteração dos avisos legados. Interface ainda depende da CI e publicação do PR.
