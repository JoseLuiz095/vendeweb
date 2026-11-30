#!/usr/bin/env python3
"""Validate synthetic request bodies against a pinned official SDK schema.

This program never reads credentials, calls a provider, or creates an order.
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

EXPECTED_SHA256 = '60e49012dc35e134b38387d966bb0c33dea4f61e889664a14242c4dcb5a1ba57'
ROOT = Path(__file__).resolve().parent.parent


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--spec', required=True, type=Path, help='Path to the pinned official spec3.sdk.json')
    args = parser.parse_args()
    try:
        from jsonschema import Draft202012Validator
    except ImportError:
        sys.exit('Instale a dependência de desenvolvimento indicada na documentação.')

    raw = args.spec.read_bytes()
    if hashlib.sha256(raw).hexdigest() != EXPECTED_SHA256:
        sys.exit('A especificação não corresponde à versão fixada; consulte a documentação.')
    spec = json.loads(raw)
    schema = {'$schema': 'https://json-schema.org/draft/2020-12/schema',
              '$ref': '#/components/schemas/OrderRequest', 'components': spec['components']}
    Draft202012Validator.check_schema(schema)
    script = """
import {buildTestPixOrder} from './supabase/functions/_shared/mercadoPagoPixCreateTest.ts';
import {buildTestCardOrder} from './supabase/functions/_shared/mercadoPagoCardCreateTest.ts';
const input={total:'50.00',externalReference:'contract_fixture',idempotencyKey:'11111111-1111-4111-8111-111111111111',payerEmail:'test_payer@example.com'};
const pix=buildTestPixOrder(input).body;
const card=buildTestCardOrder({...input,cardToken:'synthetic_token',paymentMethodId:'master',paymentType:'credit_card',installments:1}).body;
process.stdout.write(JSON.stringify({pix,card}));
"""
    result = subprocess.run(['node', '--input-type=module', '-e', script], cwd=ROOT,
                            check=True, capture_output=True, text=True, timeout=15)
    samples = json.loads(result.stdout)
    validator = Draft202012Validator(schema)
    failed = False
    for name in ('pix', 'card'):
        errors = list(validator.iter_errors(samples[name]))
        print(f'{name}: {"FALHOU" if errors else "OK"}')
        for error in errors:
            print(f'  {"/".join(map(str, error.absolute_path))}: {error.message}')
        failed |= bool(errors)
    print('Somente corpos sintéticos; não confirma credenciais, participantes ou pagamento.')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
