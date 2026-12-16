import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceActions,readWorkspacePins,workspacePreferenceKey,actionCategory} from '../src/workbench/workspaceModel.ts';
import {inspectStl,validateStlPositions,MAX_STL_TRIANGLES} from '../src/printing/stlInspection.ts';
const actions=[{label:'Preços e disponibilidade',detail:'Atualizar catálogo',to:'/admin/produtos'},{label:'Agenda',detail:'Atendimentos',to:'/admin/operacao?tab=appointments'},{label:'Financeiro',detail:'Contas',to:'/admin/financeiro'}];
test('busca ignora acentos e combina palavras sem perder a categoria',()=>{
 assert.deepEqual(workspaceActions(actions,'preco catalogo','all',[]),[actions[0]]);
 assert.deepEqual(workspaceActions(actions,'agenda','management',[]),[]);
});
test('fixados reordenam sem duplicar e não expõem destinos ausentes da lista permitida',()=>{
 assert.deepEqual(workspaceActions(actions,'','all',['/admin/financeiro']),[actions[2],actions[0],actions[1]]);
 assert.deepEqual(workspaceActions(actions.slice(0,1),'','all',['/admin/financeiro'],true),[]);
});
test('preferências toleram dados inválidos e são separadas por loja e ramo',()=>{
 assert.deepEqual(readWorkspacePins('not json'),[]);
 assert.deepEqual(readWorkspacePins(JSON.stringify(['/admin/produtos','https://example.com',null,9,'/admin/produtos'])),['/admin/produtos']);
 assert.notEqual(workspacePreferenceKey('loja-a','retail'),workspacePreferenceKey('loja-b','retail'));
 assert.notEqual(workspacePreferenceKey('loja-a','retail'),workspacePreferenceKey('loja-a','services'));
 assert.equal(actionCategory({to:'/admin/modulos?tab=rentals'}),'work');
});
const binary=(count=1)=>{const buffer=new ArrayBuffer(84+count*50);new DataView(buffer).setUint32(80,count,true);return buffer;};
const ascii='solid sample\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 10 0\nendloop\nendfacet\nendsolid sample';
test('STL binário e ASCII são reconhecidos sem calcular consumo ou preço',()=>{
 assert.deepEqual(inspectStl(binary()),{format:'binary',triangles:1});
 assert.deepEqual(inspectStl(new TextEncoder().encode(ascii).buffer),{format:'ascii',triangles:1});
});
test('STL truncado, sem faces e excessivo é rejeitado antes do carregador',()=>{
 assert.throws(()=>inspectStl(binary().slice(0,90)));
 assert.throws(()=>inspectStl(new TextEncoder().encode('solid x\nendsolid x').buffer));
 assert.throws(()=>inspectStl(binary(MAX_STL_TRIANGLES+1)),/2 milhões de triângulos/);
});
test('geometria deve ter triângulos completos e coordenadas finitas',()=>{
 assert.doesNotThrow(()=>validateStlPositions([0,0,0,10,0,0,0,10,0]));
 assert.throws(()=>validateStlPositions([0,0,0]));
 assert.throws(()=>validateStlPositions([NaN,0,0,0,0,0,0,0,0]));
 assert.throws(()=>validateStlPositions([Infinity,0,0,0,0,0,0,0,0]));
});
