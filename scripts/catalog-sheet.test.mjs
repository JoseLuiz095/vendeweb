import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalogRows} from '../src/components/admin/catalogRows.ts';
const read=text=>catalogRows(text,'A',[
 {name:'Doces',active:true,id:'1',storeId:'A'},
 {name:'Doces',active:true,id:'2',storeId:'B'},
 {name:'Frios',active:false,id:'3',storeId:'A'},
 {name:'Brindes',active:true,id:'4',storeId:'B'}
],[{name:'Bolo',storeId:'A'}]);
test('prévia separa linhas válidas sem inferir categorias de outra loja',()=>{
 const rows=read('nome;preço;categoria\n"Doce; especial";12,35;Doces\nA;1;Doces\na;2;Doces\nBolo;2;Doces\nX;2;Brindes\nY;2;Frios\nZ;-2;Doces');
 assert.deepEqual(rows.map(r=>Boolean(r.error)),[false,true,true,true,true,true,true]);
 assert.equal(rows[0].price,12.35);
 assert.equal(rows[0].categoryId,'1');
});
test('aceita colagem, bloqueia cabeçalho errado e limite excedido',()=>{
 assert.equal(read('Nome\tPreço\tCategoria\nPão\t2,50\tDoces')[0].price,2.5);
 assert.throws(()=>read('nome;categoria;preço\nA;Doces;5'));
 assert.throws(()=>read('nome;preco;categoria\n'+'Doce;2;Doces\n'.repeat(201)));
});
