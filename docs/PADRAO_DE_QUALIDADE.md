# Padrão de qualidade do VendeWeb

Abra mudanças em rascunho. Passe para revisão quando **Qualidade para revisão** estiver verde no commit atual. A checagem exige sucesso nas baterias visual e funcional. Use o mesmo nome de checagem nas regras de proteção de `main` se a aprovação automatizada também precisar bloquear o merge no GitHub.

- O Playwright compara o build da PR com o build da base no mesmo Chromium. Os casos incluem vitrine, produto, checkout, catálogo do lojista, logística e Master, a 390 e 1.366 px, com data e dados de teste fixos.
- A cobertura funcional usa o navegador, TypeScript, testes de domínio e um PostgreSQL temporário para concorrência de vendas, comprovante e locações. Serviços de pagamento são simulados.
- O axe-core verifica a navegação de categorias e a indicação de etapas do checkout. O Lighthouse mede o login móvel em três execuções. A mediana de CLS e o peso total bloqueiam o resultado fora dos limites. LCP aparece como aviso durante a coleta da linha de base.
- No GitHub, abra **Actions → Padrão de qualidade** para baixar os relatórios de antes, depois e diferença. Use dados sintéticos nas imagens, no HTML e nos traces.

## Mudança visual intencional

Analise o comparativo e as verificações de funcionalidade e acessibilidade. Se a mudança corresponde à proposta, inclua a captura exata do mesmo runner em `qa/quality/expected/` com o mesmo nome da referência. Registre na PR quais estados mudaram e por quê. Remova ou substitua uma referência existente quando o estado que ela documenta mudar. Divergências fora desses estados continuam falhando. Use o relatório para avaliar somente os pontos alterados.

## Limites da cobertura

A bateria de densidade percorre os ramos. A comparação de imagens e o axe usam cenários selecionados. O orçamento do Lighthouse usa o login. O desempenho da vitrine e do checkout com rede e GPU de aparelhos reais exige uma coleta separada.
