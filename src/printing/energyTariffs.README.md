# Referências de energia ANEEL

Snapshot de 13/12/2026, 5.473 combinações únicas município/UF e 101 distribuidoras. Licença dos dados: [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), atribuição à Agência Nacional de Energia Elétrica. A licença do conjunto derivado de tarifas é ODbL; não altera a licença do código da aplicação.

Fontes:
- [Tarifas de aplicação das distribuidoras](https://dadosabertos.aneel.gov.br/dataset/tarifas-distribuidoras-energia-eletrica).
- [IndQual Município](https://dadosabertos.aneel.gov.br/dataset/indqual-municipio).
- [Indicadores coletivos de continuidade DEC e FEC](https://dadosabertos.aneel.gov.br/dataset/indicadores-coletivos-de-continuidade-dec-e-fec).

Método: selecionar tarifas de aplicação vigentes na data do snapshot, B1 residencial e B3 convencional, detalhe não se aplica, unidade MWh. Somar TUSD + TE e dividir por 1.000. Vincular município/UF ao conjunto de unidades consumidoras IndQual, e o conjunto ao CNPJ da distribuidora do último período disponível de 2026 no DEC/FEC; manter somente distribuidores com tarifa vigente e nomes de município/UF válidos. A cidade pode ter mais de uma distribuidora. A base hidrográfica ou de municípios não garante atendimento em cada endereço. Em caso de divergência, usar a conta real. Não inclui tributos, bandeiras, iluminação pública ou outros componentes da fatura.

Formato: `providers` indexado por posição; cada B1/B3 contém [R$/kWh, fim da vigência ISO]. `cities`: [município, UF, ...índices das distribuidoras]. Se houver nova resolução, atualizar o snapshot, sem substituir automaticamente tarifas já salvas pelo lojista. A referência vencida não pode ser aplicada pelo seletor.

Preços e vida útil das impressoras são exemplos editáveis, não garantia. As fontes de consumo e preço ficam no cadastro de presets. A reserva padrão divide o preço de reposição por 5.000 horas; alternativa cautelosa usa 3.000 horas e manutenção hipotética de 10%.
