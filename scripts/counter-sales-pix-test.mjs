import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildStaticPixCopyPaste, buildPixCopyPasteWithAmount, buildPixCopyPasteWithoutAmount } from '../src/utils/pix.ts';

// Verifica a estrutura e o checksum com implementação independente do gerador.
function fields(payload) {
  const result = new Map();
  for (let cursor = 0; cursor < payload.length;) {
    const tag = payload.slice(cursor, cursor + 2), length = Number(payload.slice(cursor + 2, cursor + 4));
    result.set(tag, payload.slice(cursor + 4, cursor + 4 + length)); cursor += 4 + length;
  }
  return result;
}
function crc(payload) {
  let value = 0xffff;
  for (const character of Buffer.from(payload)) {
    value ^= character << 8;
    for (let i = 0; i < 8; i++) value = value & 0x8000 ? value << 1 ^ 0x1021 : value << 1;
    value &= 0xffff;
  }
  return value.toString(16).toUpperCase().padStart(4, '0');
}
const fixed = buildStaticPixCopyPaste({ key: 'test@example.invalid', receiver: 'Doce Lua Teste', city: 'Linhares', amount: 10 });
test('Pix geral deixa o valor aberto e preserva a chave do lojista com CRC válido', () => {
  const general = buildPixCopyPasteWithoutAmount(fixed), parsed = fields(general);
  assert.equal(parsed.has('54'), false);
  assert.equal(fields(parsed.get('26')).get('01'), 'test@example.invalid');
  assert.equal(parsed.get('59'), 'DOCE LUA TESTE');
  assert.equal(general.slice(-4), crc(general.slice(0, -4)));
  assert.equal(buildPixCopyPasteWithoutAmount(general), general);
  assert.equal(fields(fixed).get('54'), '10.00', 'Não altera o código de origem');
});
test('Pix por produto preserva valor decimal e pode ser convertido para tabela geral', () => {
  const priced = buildPixCopyPasteWithAmount(fixed, 15.5);
  assert.equal(fields(priced).get('54'), '15.50');
  assert.equal(priced.slice(-4), crc(priced.slice(0, -4)));
  assert.equal(buildPixCopyPasteWithoutAmount(priced), buildPixCopyPasteWithoutAmount(fixed));
});
test('não transforma cobrança dinâmica do banco em Pix geral sem valor', () => {
  const tlv = (tag, value) => tag + String(value.length).padStart(2, '0') + value;
  const account = tlv('00', 'BR.GOV.BCB.PIX') + tlv('25', 'pix.example.invalid/charge');
  assert.throws(() => buildPixCopyPasteWithoutAmount('000201' + tlv('26', account)), /dinâmico/);
  assert.throws(() => buildPixCopyPasteWithoutAmount('invalido'), /válido/);
});
