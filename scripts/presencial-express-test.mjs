import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const compile = (filePath) =>
  ts.transpileModule(readFileSync(filePath, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;

const moduleUrl = (code) => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;

const presencialUrl = moduleUrl(compile('src/utils/presencialFlow.ts'));
const pixUrl = moduleUrl(compile('src/utils/pix.ts'));

const { isExpressPickupMode, canFastTrackExpressStep, buildPresencialPitch } = await import(presencialUrl);
const { buildPixPayloadWithAmount } = await import(pixUrl);

// 1. Express pickup mode detection
assert.equal(isExpressPickupMode({ identifiedByQr: true, fulfillment: 'pickup', hasSelectedPoint: true }), true);
assert.equal(isExpressPickupMode({ identifiedByQr: false, fulfillment: 'pickup', hasSelectedPoint: true }), false);
assert.equal(isExpressPickupMode({ identifiedByQr: true, fulfillment: 'delivery', hasSelectedPoint: true }), false);
assert.equal(isExpressPickupMode({ identifiedByQr: true, fulfillment: 'pickup', hasSelectedPoint: false }), false);

// 2. Fast-track eligibility
assert.equal(canFastTrackExpressStep({
  expressMode: true,
  customerName: 'Maria Silva',
  customerPhone: '(27) 99999-1234',
  scheduleRequired: false,
  flexibleTimingRequired: false,
  pointInsufficientCount: 0,
}), true);

assert.equal(canFastTrackExpressStep({
  expressMode: true,
  customerName: 'M',
  customerPhone: '(27) 99999-1234',
  scheduleRequired: false,
  flexibleTimingRequired: false,
  pointInsufficientCount: 0,
}), false);

assert.equal(canFastTrackExpressStep({
  expressMode: true,
  customerName: 'Maria Silva',
  customerPhone: '12345',
  scheduleRequired: false,
  flexibleTimingRequired: false,
  pointInsufficientCount: 0,
}), false);

assert.equal(canFastTrackExpressStep({
  expressMode: true,
  customerName: 'Maria Silva',
  customerPhone: '(27) 99999-1234',
  scheduleRequired: true,
  flexibleTimingRequired: false,
  pointInsufficientCount: 0,
}), false);

assert.equal(canFastTrackExpressStep({
  expressMode: true,
  customerName: 'Maria Silva',
  customerPhone: '(27) 99999-1234',
  scheduleRequired: false,
  flexibleTimingRequired: false,
  pointInsufficientCount: 1,
}), false);

// 3. Pitch messaging
const pitchPix = buildPresencialPitch({ pointName: 'Sicoob Centro', pixEnabled: true });
assert.ok(pitchPix.headline.includes('Sicoob Centro'));
assert.ok(pitchPix.subline.includes('sem digitar chave Pix') || pitchPix.subline.includes('soma tudo'));
assert.equal(pitchPix.steps.length, 3);

// 4. PDV Express exact-value Pix generation
const payload = buildPixPayloadWithAmount({
  receiptMode: 'key',
  key: '27999991234',
  receiver: 'Doce Lua',
  city: 'Linhares',
  amount: 24.5,
  txid: 'PED28624',
});
assert.ok(payload.startsWith('000201'));
assert.ok(payload.includes('540524.50'));
assert.ok(payload.includes('PED28624'));

console.log('OK presencial-express: modo expresso por QR, fast-track, argumento de conveniência e Pix com valor exato validados.');
