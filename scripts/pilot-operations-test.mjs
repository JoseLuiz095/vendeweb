import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source=fs.readFileSync(new URL('../src/workbench/pilotOperations.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {dayKey,addDays,productionQueue,ingredientForecast,productionPurchaseOrders,productionPurchaseRows,recordedRecipeConsumption,rentalDayRows,logisticsWarnings,printingQueue,summarizeTraining}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const order=(id,status,quantity,extra={})=>({id,status,createdAt:'2026-12-11T10:00:00Z',items:[{productId:'p',productName:'Pipoca',quantity,options:[]}],...extra});
test('produção: inclui atrasados, separa recebidos, exclui prontos/cancelados e futuros',()=>{
 const q=productionQueue([order('1','confirmed',5,{inventoryStatus:'awaiting_restock'}),order('2','received',2),order('3','ready',10),order('4','cancelled',20),order('5','preparing',3,{scheduledFor:'2026-12-10T10:00Z'}),order('6','confirmed',5,{scheduledFor:'2026-12-20T10:00Z'})],'2026-12-11','America/Sao_Paulo');
 assert.equal(q.rows[0].quantity,8);assert.equal(q.rows[0].pending,2);assert.equal(q.rows[0].restock,5);assert.equal(q.orderCount,3);
 assert.deepEqual(q.confirmedOrderIds,['1','5']);
});
test('baixas registradas: estorno reduz a baixa e ajustes independentes ficam de fora', () => {
 const movement = (inventoryItemId, quantityDelta, sourceType = 'order_recipe') => ({ inventoryItemId, quantityDelta, sourceType });
 const result = recordedRecipeConsumption([
   movement('milho', -2),
   movement('milho', 0.5),
   movement('milho', -10, 'manual'),
   movement('embalagem', -3),
 ]);
 assert.deepEqual([...result], [['milho', 1.5], ['embalagem', 3]]);
});
test('insumos: rendimento, conversão e perda aplicados uma vez, opções sem estimativa fictícia',()=>{
 const item={id:'i',name:'Milho',unit:'kg',active:true};const recipes=[{id:'r',productId:'p',active:true,yieldUnit:'un',yieldQuantity:10}];const lines=[{recipeId:'r',inventoryItemId:'i',unit:'g',quantity:500,wastePercent:10}];
 const forecast=ingredientForecast([{productId:'p',quantity:20,variable:false},{productId:'p',quantity:1,variable:true}],recipes,lines,[item]);assert.ok(Math.abs(forecast.rows[0].quantity-1.1)<1e-8);assert.equal(forecast.unresolved,1);
});
test('lotes inteiros: calcula sobra por produto e agrega o mesmo insumo em uma unidade', () => {
 const item = {id:'i',name:'Milho',unit:'kg',active:true};
 const recipes = [
   {id:'r1',productId:'p1',active:true,yieldUnit:'un',yieldQuantity:10},
   {id:'r2',productId:'p2',active:true,yieldUnit:'un',yieldQuantity:5},
 ];
 const lines = [
   {recipeId:'r1',inventoryItemId:'i',unit:'g',quantity:500,wastePercent:10},
   {recipeId:'r2',inventoryItemId:'i',unit:'kg',quantity:0.25,wastePercent:0},
 ];
 const rows = [
   {productId:'p1',name:'Pipoca doce',quantity:11,variable:false},
   {productId:'p2',name:'Pipoca salgada',quantity:5,variable:false},
   {productId:'p2',name:'Variante',quantity:4,variable:true},
   {productId:'p2',name:'Só pendente',quantity:0,pending:5,variable:false},
 ];
 const proportional = ingredientForecast(rows, recipes, lines, [item]);
 assert.ok(Math.abs(proportional.rows[0].quantity - 0.855) < 1e-8);
 assert.deepEqual(proportional.batches, []);
 const whole = ingredientForecast(rows, recipes, lines, [item], true);
 assert.ok(Math.abs(whole.rows[0].quantity - 1.35) < 1e-8);
 assert.deepEqual(whole.batches.map(batch => [batch.productId, batch.count, batch.yieldQuantity, batch.demand, batch.surplus]), [
   ['p1', 2, 10, 11, 9],
   ['p2', 1, 5, 5, 0],
 ]);
 assert.equal(whole.unresolved, 1);
});
test('lotes inteiros: deixa rendimentos fracionários e unidades incompatíveis para conferência', () => {
 const item = {id:'i',name:'Milho',unit:'kg',active:true};
 const recipes = [
   {id:'r1',productId:'p1',active:true,yieldUnit:'un',yieldQuantity:2.5},
   {id:'r2',productId:'p2',active:true,yieldUnit:'un',yieldQuantity:5},
 ];
 const lines = [
   {recipeId:'r1',inventoryItemId:'i',unit:'g',quantity:250,wastePercent:0},
   {recipeId:'r2',inventoryItemId:'i',unit:'ml',quantity:500,wastePercent:0},
 ];
 const rows = [
   {productId:'p1',name:'Rendimento fracionário',quantity:2,variable:false},
   {productId:'p2',name:'Unidade incompatível',quantity:6,variable:false},
 ];
 const proportional = ingredientForecast(rows, recipes, lines, [item]);
 assert.ok(Math.abs(proportional.rows[0].quantity - 0.2) < 1e-8);
 assert.deepEqual(ingredientForecast(rows, recipes, lines, [item], true), {rows:[],unresolved:2,unresolvedRows:rows,batches:[]});
});
test('calendário: horário local e intervalo semiaberto, cancelado fora da loja conserva registro',()=>{
 const from='2026-12-11T00:00:00',to='2026-12-12T00:00:00';const rows=[{id:'a',starts_at:from,ends_at:to,status:'reserved'},{id:'b',starts_at:from,ends_at:to,status:'cancelled'},{id:'c',starts_at:from,ends_at:to,status:'cancelled',checked_out_at:from}];
 assert.deepEqual(rentalDayRows(rows,'2026-12-11',Date.parse(to)).map(r=>r.id),['a','c']);assert.equal(rentalDayRows(rows,'2026-12-12',Date.parse(to)).length,0);
 assert.equal(addDays('2026-12-31',1),'2027-01-01');assert.equal(dayKey('2026-12-12T01:00:00Z','America/Sao_Paulo'),'2026-12-11');
});
test('logística: alerta sobreposição entre eventos do mesmo tipo e distingue devolução',()=>{
 const a={id:'a',offer_id:'p',order_id:'o1',starts_at:'2026-12-11T09:00Z',ends_at:'2026-12-11T12:00Z',status:'reserved'};
 const b={...a,id:'b',order_id:'o2',starts_at:'2026-12-11T13:00Z',ends_at:'2026-12-11T16:00Z'};
 const l=[{order_id:'o1',collection_at:'2026-12-11T14:00Z'}];
 assert.equal(logisticsWarnings([a,b],l).length,1);assert.equal(logisticsWarnings([a,{...b,returned_at:b.ends_at}],l).length,0);assert.equal(logisticsWarnings([a,b],[{...l[0],collection_at:b.starts_at}]).length,0);
});
test('impressão: total por peça e por lote, sem contar concluídos nem duplicar cálculo',()=>{
 const jobs=[{status:'waiting',quantity:5,plan:{hours:2,time_basis:'piece'}},{status:'printing',quantity:10,plan:{hours:3,time_basis:'batch'}},{status:'completed',quantity:20,plan:{hours:100,time_basis:'batch'}},{status:'waiting',quantity:1,plan:{hours:0,time_basis:'batch'}}];
 assert.deepEqual(printingQueue(jobs,8,2),{hours:13,missing:1,count:3,pieces:16,days:1});assert.equal(printingQueue(jobs,0,2).days,null);
});
test('fitness: ausência de registro não é ausência de atividade; pedidos de orientação sem revisão',()=>{
 const s={status:'completed',completed_at:'2026-12-01T10:00Z',results:[{perception:'guidance'}],reviewed_at:null};
 const r=summarizeTraining([s,{...s,status:'active'}],7,Date.parse('2026-12-11T10:00Z'));assert.equal(r.needsContact,true);assert.equal(r.requests,1);assert.equal(r.needsReview,1);assert.equal(summarizeTraining([{...s,reviewed_at:'2026-12-02'}],30,Date.parse('2026-12-11T10:00Z')).requests,0);
});

test('compras da produção: agrega fichas e usa uma vez o saldo após deduplicar pedidos', () => {
 const first = order('1', 'confirmed', 3);
 const second = order('2', 'preparing', 2, {items:[{productId:'p2',productName:'Pipoca especial',quantity:2}]});
 const selected = productionPurchaseOrders([
   first, first, second, order('3','received',5), order('4','ready',8), order('5','cancelled',12),
   order('6','confirmed',10,{scheduledFor:'2026-12-12'}),
 ], '2026-12-10', '2026-12-11', 'America/Sao_Paulo');
 const queue = productionQueue(selected, '2026-12-11');
 const recipes = [
   {id:'1',productId:'p',active:true,yieldUnit:'un',yieldQuantity:2},
   {id:'2',productId:'p2',active:true,yieldUnit:'un',yieldQuantity:1},
 ];
 const items = [
   {id:'i',name:'Milho',unit:'g',active:true,currentQuantity:10},
   {id:'e',name:'Pote',unit:'un',kind:'packaging',active:true,currentQuantity:0},
 ];
 const lines = [
   {recipeId:'1',inventoryItemId:'i',unit:'g',quantity:20,wastePercent:0},
   {recipeId:'2',inventoryItemId:'i',unit:'g',quantity:10,wastePercent:0},
   {recipeId:'2',inventoryItemId:'e',unit:'un',quantity:1,wastePercent:0},
 ];
 const forecast = ingredientForecast(queue.rows, recipes, lines, items);
 const rows = productionPurchaseRows(forecast, []);
 assert.equal(queue.orderCount, 2);
 assert.deepEqual(rows[0], {item:items[0],quantity:50,remaining:50,stockUsed:10,shortage:40});
 assert.equal(rows[1].shortage, 2);
 const withMovements = productionPurchaseRows(forecast, [
   {inventoryItemId:'i',sourceType:'order_recipe',quantityDelta:-12},
   {inventoryItemId:'i',sourceType:'order_recipe',quantityDelta:2},
 ]);
 assert.equal(withMovements[0].shortage, 30);
 const incompatible = ingredientForecast(queue.rows, recipes, [{...lines[1],unit:'ml'}], items);
 assert.equal(incompatible.unresolved, 2);
 assert.deepEqual(incompatible.rows, []);
});

test('compras: atrasados opcionais, sem incluir cancelados nem datas inválidas',()=>{
 const orders=[order('atrasado','confirmed',2,{scheduledFor:'2026-12-09'}),order('hoje','preparing',3),order('cancelado','cancelled',3),order('futuro','confirmed',3,{scheduledFor:'2026-12-20'}),order('invalido','confirmed',3,{createdAt:'invalid'})];
 assert.deepEqual(productionPurchaseOrders(orders,'2026-12-11','2026-12-17').map(o=>o.id),['hoje']);
 assert.deepEqual(productionPurchaseOrders(orders,'2026-12-11','2026-12-17',undefined,true).map(o=>o.id),['atrasado','hoje']);
});
test('compras: estoque negativo não representa saldo utilizável',()=>{
 const [row]=productionPurchaseRows({rows:[{item:{id:'i',currentQuantity:-2},quantity:5}]},[]);
 assert.equal(row.stockUsed,0);
 assert.equal(row.shortage,5);
});
