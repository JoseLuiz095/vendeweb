# Revisão de 21 e 22/12/2026 — estabilidade e continuidade visual

Base conferida: `e43219c` na main, PRs #413–#427 e recuperação de sessão da #428. A branch incorpora os commits da #428 para testar a correção junto do diagnóstico. Não aplicar novamente esses commits se a #428 entrar primeiro.

## Para operação e suporte

- Catálogo 3D → Editar produto/Ver detalhes: consulta o cálculo salvo, recupera uma leitura com sessão recusada uma vez e diferencia cálculo ausente de erro. Mantém preço explícito e parâmetros por peça/lote/ciclo. O resumo ocupa quatro colunas no desktop e duas no celular; taxas e adicionais ficam recolhidos na edição.
- Mesa de trabalho 3D: falha de indicador permite atualizar somente os indicadores e limpa o erro quando a leitura volta. Falha não se apresenta como valor zero.
- Falha de arquivo da interface: aparece uma opção de recuperação; a recarga depende de confirmação e pode perder alterações não salvas. Avisos de preload mantêm o formulário montado; falha fatal de renderização pode impedir recuperá-lo.
- Master → Diagnóstico: “Recursos e dependências por ramo” abre quando há implantação pendente. A Central de incidentes distingue recurso técnico e rota; o prompt continua omitindo dados privados.
- A captura comum cobre falhas de `restFetch` nas rotas administrativas, inclusive erros tratados pela tela. Captura apenas método, recurso sem filtros, código, rota e loja. Repetições idênticas: no máximo um registro por 30 segundos/aba; falhas da própria telemetria não se realimentam. Não é cobertura de todos os SDKs, consoles ou visitantes públicos.
- Consultar incidentes passa a ser parte das instruções do projeto. Ausência de log não comprova ausência de falha.

## Produção — confirmado por catálogo e ACL

Foram instaladas quatro correções Fitness (modelos privados, versões atribuídas, retorno do primeiro treino, sincronização) e a consulta de 19 dependências no Master. A cópia de modelo cria exercícios sem anotações privadas, preservando o original e sem DELETE. Nenhuma ficha clínica ou pedido real foi usado para testes de escrita.

| Arquivo local | Versão registrada no Supabase |
| --- | --- |
| 20261221150000_food_fitness_private_workout_templates.sql, revisado nesta PR | 20261223021659 |
| 20261221151000_food_fitness_personal_workout_versions.sql | 20261223021712 |
| 20261221152000_food_fitness_first_workout_followup.sql | 20261223021720 |
| 20261221172000_food_fitness_training_sync_set.sql | 20261223021726 |
| 20261223021311_food_master_operational_readiness.sql | 20261223021809 |

Não executar db push para reconciliar timestamps: comparar nome, corpo e estrutura efetiva.

## Implantações ainda pendentes

O diagnóstico estrutural confirmou ausência de oito dependências: Central Comercial, aceite de Serviços, tentativas de entrega da Floricultura, relatório de campanhas, unidades físicas de Locações, agenda/encaixes de Beleza, preparação inicial do catálogo e tabela de planos por ramo. Disponibilidade por período de Locações e estrutura 3D já existem.

A revisão automática bloqueou a instalação da base da Central Comercial como ampliação de escopo; autorização específica foi solicitada para as quatro migrations de Comercial/Serviços/Floricultura. Não houve tentativa indireta. Beleza também depende de estruturas anteriores de catálogo/planos ausentes; não instalar sua migration histórica em lote nem inventar valores. Campanhas e unidades físicas precisam de implantação própria revisada. A presença da RPC não comprova Edge Function atualizada, credenciais nem jornada real.

A sessão do navegador disponível não tem acesso Master. Leitura dos logs e catálogo foi feita pelo conector autorizado; homologação visual autenticada de produção permanece pendente. Frontend desta branch não foi publicado nem integrado à main.

## Evidências

Logs do período tinham três registros de falha de importação de arquivos da interface; consultas tratadas de impressão não estavam instrumentadas. Esses registros não permitem medir uso completo por ramo.

Testes locais incluem recuperação de sessão, privacidade/contexto da captura, PostgreSQL descartável (produção 3D, histórico de cálculos, Fitness, Comercial, campanhas, locação e Beleza), menu dos 11 perfis do fixture e harness próprio de Beleza. Navegador com backend sintético cobre 320/390/768/1366 px conforme cenário, movimento reduzido, edição e persistência 3D, retorno de indicador, indisponibilidade da telemetria, Master, QR de pontos, recepção/treino/nutrição, serviços/floricultura e vitrine de locação. Relatar checks e eventuais falhas finais na PR; não usar esses testes como comprovação de produção.

Cinco falhas da bateria ampliada eram bloqueio do fixture de QR por porta fixa; o fixture passou a usar a origem da configuração. A vitrine de Locações passou a simular seu catálogo próprio com o módulo explicitamente habilitado. Asserções e validações foram mantidas.
