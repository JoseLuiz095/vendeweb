# Fatiamento experimental e simplificação da oficina

## Escopo
- A mesa de trabalho mantém ações principais e recolhe indicadores, listas e atalhos de consulta em "Ver indicadores e detalhes da oficina". Os cartões de materiais recolhem custo, estoque mínimo e previsão.
- A importação oferece, somente com VITE_EXPERIMENTAL_SLICER=true no build de uma prévia isolada, fatiamento local de STL binário no navegador usando three-slicer 0.4.5.
- A função usa um worker e apresenta parâmetros de teste, gramas e horas estimadas. O lojista escolhe se preenche a previsão; isso não grava pedidos, altera estoque, publica preço ou confirma pagamento.
- O pacote usa AGPL-3.0-or-later e inclui avisos de terceiros. A licença raiz do VendeWeb é restritiva; avaliar compatibilidade e obrigações de distribuição do código antes de habilitar ou publicar a ferramenta. O código da dependência e suas licenças acompanham o pacote npm.
- O flag é global ao build, não restringe por loja: usá-lo apenas em ambiente isolado de teste, com dados fictícios, até existir controle real por loja e autorização no servidor.

## Limites obrigatórios
- Somente STL binário é fatiado nesta etapa; 3MF e G-code fatiados continuam no importador existente. Modelos 3MF não fatiados, associação automática aos filamentos, cotação pública e modo de preço automático não estão implementados.
- Os perfis exibidos são parâmetros iniciais genéricos, não um perfil Bambu A1 validado. Não garante volume de impressão, orientação, purga, viabilidade ou resistência; comparar com Bambu Studio e impressões reais antes de qualquer decisão comercial.
- O próprio projeto relata diferenças de tempo entre variantes do kernel e configurações não suportadas. Avisos do motor bloqueiam uso da previsão. Falhas ou falta de dados não são tratadas como custo zero.
- O usuário deve conferir a densidade do material; as unidades e pesos são estimativas da mesa. Em caso de dúvida, usar o importador do Bambu Studio e revisão manual.
- O fatiador e o worker são carregados sob demanda; o build inclui arquivos WASM de aproximadamente 6 MB cada, sob demanda. Requer navegador compatível e recursos suficientes. Cancelar encerra o worker.
- Um arquivo STL experimental pode ser usado em mais de um lote; a deduplicação automática de importações fatiadas não deve bloquear essa repetição.

## Verificações
- Executado exemplo oficial do pacote com um cubo: gerou G-code e estimativa.
- Teste Playwright com cubo binário e backend fictício verifica fatiamento, aviso, ação de usar previsão e ausência de escrita antes da confirmação.
- Typecheck e build completos executados localmente. Vite exige worker no formato ES.
- Pendente comparar resultados com Bambu Studio, executar impressão física e revisar licença e implantação. O modo de orçamento automático não deve ser liberado até validação server-side de custos, perfil e dados.

Referência do código e da licença: https://github.com/kimgh06/Three_Slicer/tree/main/packages
