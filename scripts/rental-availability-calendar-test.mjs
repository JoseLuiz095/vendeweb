import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source=fs.readFileSync(new URL('../src/modules/rentalAvailability.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {rentalRequirements,mergeRentalDays}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const date='2026-12-20';
const item=(offer_id,free)=>({offer_id,days:[{day:date,free}]});
test('combo: soma itens duplicados e considera quantidade de cada componente',()=>{
 const requirements=rentalRequirements([{offer_id:'a',quantity:2},{offer_id:'a',quantity:1},{offer_id:'b',quantity:2}]);
 assert.deepEqual(requirements,[{offerId:'a',quantity:3},{offerId:'b',quantity:2}]);
 assert.deepEqual(mergeRentalDays([item('a',5),item('b',8)],requirements),[{day:date,free:1}]);
});
test('combo: não anuncia disponibilidade parcial quando falta equipamento ou identificador',()=>{
 assert.deepEqual(mergeRentalDays([item('a',5)],[{offerId:'a',quantity:1},{offerId:'b',quantity:1}]),[]);
 assert.deepEqual(rentalRequirements([{quantity:1}]),[]);
});
test('combo: quantidades inválidas e datas sem informação são conservadoras',()=>{
 assert.deepEqual(rentalRequirements([{offer_id:'a',quantity:0}]),[]);
 assert.deepEqual(mergeRentalDays([item('a',3),{offer_id:'b',days:[]}],[{offerId:'a',quantity:1},{offerId:'b',quantity:1}]),[{day:date,free:0}]);
 assert.deepEqual(mergeRentalDays([item('a',1)],[{offerId:'a',quantity:2}]),[{day:date,free:0}]);
});
