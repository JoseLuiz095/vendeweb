import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planPrintMaterials} from '../src/modules/printPlanning.ts';
const item={id:'pla',name:'PLA',unit:'kg',currentQuantity:1};
const job=(id,quantity,grams,status='waiting')=>({id,quantity,status,plan:{materials:[{inventory_item_id:'pla',quantity:grams,unit:'g',basis:'piece'}]}});
test('soma lotes e converte unidades para detectar falta conjunta',()=>{
 const result=planPrintMaterials([job('a',4,150),job('b',3,200)], [item]);
 assert.equal(result.materials[0].required,1.2);
 assert.ok(Math.abs(result.materials[0].missing-.2)<1e-10);
 assert.equal(result.materials[0].jobs,2);
 assert.equal(item.currentQuantity,1);
});
test('não inclui concluídos e não multiplica previsão por lote pela quantidade',()=>{
 const batch=job('a',10,500);batch.plan.materials[0].basis='batch';
 const result=planPrintMaterials([batch,job('b',100,500,'completed')],[item]);
 assert.equal(result.materials[0].required,.5);
 assert.equal(result.materials[0].remaining,.5);
});
test('aponta materiais ausentes e unidades incompatíveis sem inventar consumo',()=>{
 const a=job('a',1,100);a.plan.materials[0].unit='un';
 const b=job('b',1,50);b.plan.materials[0].inventory_item_id='absent';
 const c=job('c',1,50);c.plan.materials=[];
 const result=planPrintMaterials([a,b,c],[item]);
 assert.equal(result.unresolved,3);assert.equal(result.materials[0].required,0);
 assert.equal(result.materials[0].invalid,true);
});
test('múltiplos filamentos e status em impressão são computados sem duplicar trabalhos',()=>{
 const a=job('a',1,300,'printing');a.plan.materials.push({...a.plan.materials[0],quantity:200});
 const result=planPrintMaterials([a],[item]);
 assert.equal(result.materials[0].required,.5);assert.equal(result.materials[0].jobs,1);
});
test('lote com material repetido sinaliza falta e ignora cadastro inativo',()=>{
 const a=job('a',1,600);a.plan.materials.push({...a.plan.materials[0],quantity:500});
 const result=planPrintMaterials([a],[item]);
 assert.ok(Math.abs(result.materials[0].missing-.1)<1e-10);
 const inactive=planPrintMaterials([a],[{...item,active:false}]);
 assert.equal(inactive.unresolved,2);
 assert.deepEqual(inactive.materials,[]);
});
