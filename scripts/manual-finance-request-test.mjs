import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import ts from 'typescript';
const js=ts.transpileModule(readFileSync('src/services/manualFinanceRequest.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {manualFinanceRequest}=await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
test('retém chave sem confirmação, separa lojas/payload e renova após sucesso',async()=>{
 const a=await manualFinanceRequest('user:store',{amount:10});const b=await manualFinanceRequest('user:store',{amount:10});assert.equal(a.key,b.key);
 assert.notEqual(a.key,(await manualFinanceRequest('user:other',{amount:10})).key);assert.notEqual(a.key,(await manualFinanceRequest('user:store',{amount:20})).key);
 a.confirmed();assert.notEqual(a.key,(await manualFinanceRequest('user:store',{amount:10})).key);
});
