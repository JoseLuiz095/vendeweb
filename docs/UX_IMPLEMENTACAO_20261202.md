# Implementação da auditoria de simplicidade

Base: main a6ad4798504cf0a1fb792c9fd6455293258c4501. Escopo de apresentação compartilhada/shared_future, com particularidades de ramo. Admin Master excluído.

Alterações aplicadas: detalhes essenciais do pedido; navegação em pastas com preferência por loja/perfil; configuração com alvos maiores; formulários progressivos e exemplos por ramo; visão Cozinha; intenção de gasto/compra explícita; escopo dos indicadores; renovação e estoque avançado; vocabulário e rodapé de compra; explicação de segurança compacta. Notificações nomeadas como estado do dispositivo, sem inventar uma caixa de ocorrências persistente.

Fitness: biblioteca móvel recolhível; estado de peso visível; autorizações acessíveis; atalhos de oferta e contratação; metadados de documentos em detalhes; contexto profissional pela URL; pessoas paginadas; horários por dia e continuidade agenda/compra pelos registros autorizados. Preservados consentimentos e revisão profissional.

3D e módulos: fila ativa identificada/limpável; pendências da oficina visíveis; calculadora com ação compatível; reserva e pedido contextualizados; checklists progressivos; formulários operacionais sob demanda; links de campanha; tradução de estados técnicos; catálogo de eventos identificado; edição de ofertas com foco; seleção de combos organizada; dock legível; canal de consulta indisponível informado.

## Verificação executada

- 7 testes Node passaram: preferências isoladas, armazenamento bloqueado, retorno local autorizado, estados e próximos passos.
- Parse dos 42 TS/TSX modificados: sem erro de sintaxe.
- git diff --check passou.
- Especificação Playwright com dados fictícios adicionada para as rotinas compartilhadas.

## Pendências obrigatórias antes de integrar

Typecheck completo, build e Playwright não executados localmente: npm ci falhou por dependência ausente no cache (yoga-layout) e falha de DNS ao acessar registry.npmjs.org. O workflow ux-audit e os workflows existentes devem validar a PR. Parse não equivale a typecheck.

As alterações Fitness/verticais foram preservadas após interrupção das frentes; precisam de revisão integrada, testes de navegação e validação visual com contas autorizadas. Não houve pagamento, pedido real, migration, alteração de serviço, credencial, API ou deploy. Não integrar enquanto as verificações pendentes não passarem.
