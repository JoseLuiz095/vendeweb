# Beleza e Estética — entrega inicial (09/12/2026)

## Escopo implementado
- Segmento `beauty`: escolha no cadastro e Master, tema, vitrine e navegação dedicada, demonstração comercial ilustrativa. Preço de assinatura inicial herdado da tabela de serviços, editável pelo Master; sem reprecificar contratos existentes.
- Catálogo de serviços e variantes independentes (preço/duração, preparo, equipamento), equipe e jornadas, intervalos, folgas/bloqueios, agendamentos manuais e online com seleção de até 5 serviços sequenciais do mesmo profissional.
- Sinal fixo por serviço, percentual, integral ou dispensado, por data do atendimento e escopo, precedência, expiração, revalidação de cotação, registro manual conciliado e estorno; pagamentos tardios não reabrem horário. Comanda com saldo, atendimentos, comissão prevista e repasse manual idempotente, ficha administrativa, insumos e custo histórico de consumo; caixa operacional com lançamentos por data e valores de atendimentos por data. Clientes reutilizam o cadastro compartilhado.
- Solicitações de orçamento, encaixe e plano, inclusive fluxo público com Turnstile, autorização de contato e protocolo; histórico de clientes e link manual de WhatsApp. Não envia mensagens automaticamente.
- Segurança: tabelas privadas com RLS sem grants diretos, RPCs com verificação de loja, função, segmento e módulos; sem acesso do Master a fichas por privilégio global. Publicação da agenda opt-in. Escritas públicas exclusivamente Edge Function com Turnstile e validação de origem, payload e conta service role; servidor calcula valores e bloqueia concorrência por loja. Guardas contra agenda genérica paralela e mudança de ramo com atendimentos ativos.

## Limites da entrega inicial
- Caixa de serviços específico não gera recebíveis duplicados no financeiro geral; integração consolidada ainda exige mapeamento das regras financeiras existentes.
- Sinal Pix/cartão registrado depois de conferência humana. Não cria cobrança Mercado Pago, não realiza estorno bancário e não simula confirmação automática. Fluxos de OAuth, seller e webhook precisam de homologação antes de habilitar cobrança online.
- Sem portal de autoatendimento pós-reserva com credencial individual, recorrência de agenda, cobrança de assinatura/pacotes, transferência bancária automatizada de repasses, paralelismo entre profissionais, formulários clínicos, fotos privadas ou IA. Solicitações de plano são leads, não assinaturas.
- Agenda em horário de Brasília, limite de 90 dias; 1 recurso por variação, conservadoramente bloqueado pelo atendimento inteiro. Listas com limites explícitos; os próximos incrementos são paginação e filtros por período, equipe granular, ficha de estoque por receita e atendimento com múltiplos profissionais.
- A demonstração comercial é fictícia; provisionamento técnico de lojas de demonstração em homologação não foi ampliado nesta etapa.

## Validação e publicação
1. Revisar diffs, TypeScript e testes de CI.
2. Em ambiente não produtivo, efetuar `npm ci`, `npm run typecheck`, `npm run test:segments`, `npm run test:beauty`, `npm run test:beauty:ui` (após instalar dependências QA e Chromium), e testes QA do repositório. Teste SQL usa PGlite descartável com contratos mínimos do núcleo, não banco real. O preview isolado importa os componentes reais, simula transporte e Captcha, bloqueia rede externa e testa 320/390/1366px.
3. Reconciliar o histórico antes de aplicar, em ordem, as migrations 20261202160000 (cadastro com catálogo), 20261203120000 (renovação por ramo), 20261203121000 (consulta da renovação), 20261209143000 (preços publicados), 20261209160000 (ramo Beleza) e 20261209160100 (operações de Beleza). Em 09/12, o Supabase VendeWeb ainda não tinha as tabelas de catálogo inicial, seleção de ramos para renovação, preços por ramo e serviços de Beleza. A suíte de Beleza executa essa sequência em PGlite. A homologação ainda precisa validar lojas separadas, cadastro, cobrança, concorrência e RLS no Supabase.
4. Publicar as Edge Functions alteradas food-platform-create-store, food-public-self-signup e nova food-beauty-booking somente após a migration. A nova função exige TURNSTILE_SECRET_KEY, PUBLIC_APP_ORIGINS (quando necessário) e configurações Supabase existentes. Conferir Turnstile action beauty-booking e hosts reais.
5. Validar criação de loja, publicação da agenda, reserva real em teste, atendimento e fechamento. Só depois considerar disponibilização para lojas reais; não aplicar migration nem deploy diretamente a partir desta entrega.

## Base e referências
Base GitHub main: ef235b9d46c8d24eae88aaaa1fdcdbfceb14c0ae. Regras de comprimento/duração e sinal inspiradas em funcionalidades públicas de Fresha/Trinks. A ideia de formulário de plano foi inspirada na API pública italomks/backend-barbaduck; nenhum trecho de seu código foi copiado. Identidade visual e implementação são do VendeWeb.
