# Estúdio de conteúdo e notificações — Fitness e Nutrição

Classificação: vertical `food`, reutilizando a área profissional e as RPCs existentes. Não altera banco, pagamentos, RLS, permissões nem Edge Functions.

## Uso
1. No painel Fitness, clique em **Conteúdo e notificações** (ou na aba equivalente da área profissional).
2. Escolha a data inicial, frequência (uma vez por semana ou seis dias de segunda a sábado, excluindo domingo) e horário de Brasília (08h por padrão). **Novas ideias** altera a seleção de temas. Cada card é um rascunho, não uma programação de envio.
3. Alterne Notificação, Post, Story ou Reels para copiar texto, legenda ou roteiro. Baixe a arte PNG original com o nome da loja (1080×1080, 1080×1350 ou 1080×1920). A arte pode abreviar o texto; copie a legenda inteira. Publique manualmente nas redes sociais. O botão de IA preenche o pedido no assistente existente; gere e revise a sugestão antes de usar.
4. **Preparar notificação** leva título, corpo, categoria e horário ao editor de envio. Escolha um aluno autorizado ou até vinte alunos com consentimento compatível. Salvar rascunho não envia. Marque explicitamente a revisão e programe. Para o próximo horário permitido, use a opção de cerca de três minutos. Cada destinatário terá um registro próprio; não há reenvio automático em caso de falha parcial. Confira o histórico.
5. **Preparar publicação na vitrine** abre o mesmo editor para publicação pública; não publica no Instagram, TikTok ou WhatsApp. Notificação é mensagem interna na caixa de entrada do aluno, não push. Os lembretes pessoais com push continuam no fluxo existente.
6. Temas sensíveis (medicamentos, anabolizantes, pré-treino, álcool) podem ser preparados como tema em branco para o profissional escrever e revisar dentro de sua competência. A IA existente não é liberada para prescrições nem fornece doses; não envie dados de alunos.

A lista de destinatários usa as autorizações retornadas pelo servidor. O backend revalida consentimento ao salvar, aprovar e publicar. Cada registro é individual e o histórico permite cancelamento conforme regras já existentes.

Referência de produto: conversa compartilhada sobre notificações educativas MFIT, com calendário, mensagens copiáveis, novas ideias e artes. Nenhuma mensagem real foi criada, enviada ou agendada durante o desenvolvimento.

## Teste
Padrão de qualidade: PR rascunho até gate verde; testes Premium no navegador cobrem frequência, formato, PNG, rascunho sem envio, agrupamento com autorização e data em Brasília, personal/nutrição e responsividade. Usar dados sintéticos e capturas do runner.
