# Validação local do contrato de Orders

O diagnóstico usa os geradores existentes de Pix e cartão do piloto e o arquivo `spec3.sdk.json` do repositório oficial [mercadopago/openapi](https://github.com/mercadopago/openapi), licença Apache-2.0, commit `4bf7b8751434d29f5a1d9a2dfe498c69ce50d3cb`. A ferramenta `jsonschema` valida apenas os corpos sintéticos contra `OrderRequest`. Não acessa segredos, faz chamadas à rede ou cria pagamentos.

Em um ambiente de desenvolvimento com Node >= 22.18 e Python:

```sh
git -c core.autocrlf=false clone https://github.com/mercadopago/openapi.git mp-openapi
git -C mp-openapi checkout 4bf7b8751434d29f5a1d9a2dfe498c69ce50d3cb
python -m pip install -r scripts/requirements-mp-contract.txt
python scripts/mercadopago-orders-contract-check.py --spec mp-openapi/spec3.sdk.json
```

A ferramenta verifica o SHA-256 do arquivo para evitar usar silenciosamente outro contrato. O clone é externo ao repositório VendeWeb e não deve ser commitado. Ela usa deliberadamente a variante SDK: a variante reference do mesmo commit contém valores de `enum` como objetos de documentação, que não são equivalentes aos valores string usados nos pedidos e geram falsos erros ao validar JSON Schema.

**Limites:** o teste não confirma credenciais, identidade do vendedor ou comprador, tokens OAuth, cabeçalhos, idempotência, webhooks, estado de pedidos ou pagamento aprovado. A especificação e a documentação divergem na forma da chave de idempotência; não alterar chaves já reservadas com base neste diagnóstico. A comparação entre seller OAuth e credencial direta usou contas diferentes; não atribuir a recusa a uma única causa sem evidência do provedor.
