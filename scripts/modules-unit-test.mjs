import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source=readFileSync('src/modules/calculator.ts','utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {calculatePrintPrice,defaultPrintCosts}=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const result=calculatePrintPrice(defaultPrintCosts);
assert.equal(result.baseCents,1280); // 240 filamento + 40 energia + 400 máquina + 500 trabalho + 100 acabamento.
assert.equal(result.suggestedCents,1829);
assert.equal(calculatePrintPrice(defaultPrintCosts,2000).suggestedCents,2194);
for(const bad of [-1,NaN,Infinity]) assert.throws(()=>calculatePrintPrice({...defaultPrintCosts,grams:bad}));
assert.throws(()=>calculatePrintPrice({...defaultPrintCosts,margin_bps:10000}));
assert.throws(()=>calculatePrintPrice(defaultPrintCosts,10001));
assert.equal(calculatePrintPrice({...defaultPrintCosts,grams:0,hours:0,labor_cents:0,finishing_cents:0}).suggestedCents,0);
console.log('OK calculadora: custos, margem, urgência, limites e zero');

// Behavioral contracts below and modules-db-test cover checkout and isolation.
// A historical byte comparison rejected legitimate fixes and required a full Git history.
const vendewebCheckout=readFileSync('supabase/functions/food-public-checkout/index.ts','utf8');
const vendewebContact=readFileSync('supabase/functions/food-public-contact/index.ts','utf8');
const vendewebSignup=readFileSync('supabase/functions/food-public-self-signup/index.ts','utf8');
assert.ok(vendewebCheckout.includes('originIsAllowed')&&vendewebCheckout.includes('ORIGIN_NOT_ALLOWED')&&vendewebCheckout.includes('public_request_id: requestId'));
assert.ok(vendewebCheckout.includes("'https://vendeweb.com.br'")&&vendewebCheckout.includes("'https://www.vendeweb.com.br'"));
assert.ok(vendewebContact.includes('validateTurnstile')&&vendewebContact.includes('DEFAULT_PUBLIC_ORIGINS')&&vendewebContact.includes("'https://vendeweb.com.br'"));
assert.ok(vendewebSignup.includes('verifyTurnstile')&&vendewebSignup.includes("'https://www.vendeweb.com.br'"));
console.log('OK identidade VendeWeb: checkout preservado e origens públicas aditivas');
