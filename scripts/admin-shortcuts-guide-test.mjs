import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {test} from 'node:test';
const require=createRequire(import.meta.url);
const ts=require('typescript');
const url=code=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
const compile=(path)=>ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const policyUrl=url(compile('src/segments/adminShortcutPolicy.ts'));
const {isAdminShortcutAvailable,isAdminShortcutCurrent,visibleAdminShortcuts}=await import(policyUrl);
const {getAdminPageGuide}=await import(url(compile('src/segments/adminPageGuides.ts').replace('./adminShortcutPolicy',policyUrl)));
const {SEGMENT_PLAYBOOKS}=await import(url(compile('src/segments/segmentPlaybooks.ts')));
const {officePaths}=await import(url(compile('src/fitness/officeModel.ts')));
const {printingSections}=await import(url(compile('src/printing/officeModel.ts')));
const base={segment:'food',role:'owner',limited:false,finance:true,analytics:true,counterSales:true,support:true,tracksStock:true,printingOffice:false,modules:['clients','appointments','training','nutrition','creator','rentals','custom']};
test('atalhos de todos os doze ramos respeitam módulos, plano, venda presencial e suporte',()=>{
 assert.equal(Object.keys(SEGMENT_PLAYBOOKS).length,12);
 for(const [segment,playbook] of Object.entries(SEGMENT_PLAYBOOKS)){
  const blocked={...base,segment,finance:false,analytics:false,counterSales:false,support:false,tracksStock:false,modules:[]};
  const available=visibleAdminShortcuts([...playbook.quickActions,...playbook.mobileDock],blocked);
  for(const item of available){
   assert.doesNotMatch(item.to,/financeiro|analytics|vendas-presenciais|atendimento|tab=(clients|appointments|campaigns|rentals)|impressao-3d/);
  }
  assert.ok(available.some(item=>item.to==='/admin'),segment);
  assert.ok(getAdminPageGuide('/admin','','',{...base,segment},false,false).steps.length>=3,segment);
 }
});
test('acesso disponível preserva os atalhos e acesso limitado não conduz a pedidos',()=>{
 assert.equal(isAdminShortcutAvailable('/admin/vendas-presenciais',base),true);
 assert.equal(isAdminShortcutAvailable('/admin/financeiro',base),true);
 assert.equal(isAdminShortcutAvailable('/admin/analytics',base),true);
 assert.equal(isAdminShortcutAvailable('/admin/operacao?tab=clients',base),true);
 assert.equal(isAdminShortcutAvailable('/admin/modulos?tab=rentals',base),true);
 assert.equal(isAdminShortcutAvailable('/admin/atendimento',base),true);
 assert.equal(isAdminShortcutAvailable('/admin/ia',{...base,role:'manager'}),false);
 assert.equal(isAdminShortcutAvailable('/admin/vendas-presenciais',{...base,role:'staff'}),false);
 assert.equal(isAdminShortcutAvailable('/admin/modulos?tab=rentals',{...base,role:'staff'}),false);
 assert.equal(isAdminShortcutAvailable('/admin/estoque',{...base,segment:'nutrition',tracksStock:false}),false);
 for(const path of ['/admin/pedidos','/admin/pedidos?queue=payment','/admin/financeiro','/admin/ia','/admin/vendas-presenciais','/admin/modulos?tab=rentals','/admin/operacao?tab=clients']){
  assert.equal(isAdminShortcutAvailable(path,{...base,limited:true}),false,path);
 }
 assert.equal(isAdminShortcutAvailable('/admin/produtos/novo',{...base,limited:true}),true);
 assert.equal(isAdminShortcutAvailable('/admin/impressao-3d/producao',{...base,segment:'printing3d',printingOffice:true}),true);
 assert.equal(isAdminShortcutAvailable('/admin/mesas',{...base,segment:'food'}),true);
 assert.equal(isAdminShortcutAvailable('/admin/mesas',{...base,segment:'food',role:'attendant'}),true);
 for(const seg of ['nutrition','confectionery','florist','rentals']) assert.equal(isAdminShortcutAvailable('/admin/mesas',{...base,segment:seg}),false,seg);
 assert.equal(isAdminShortcutAvailable('/admin/mesas',{...base,segment:'food',limited:true}),false);
 for(const seg of ['retail','services','food']) assert.equal(isAdminShortcutAvailable('/admin/gestao-comercial',{...base,segment:seg}),true,seg);
 for(const seg of ['personal','fitness','nutrition','creator','beauty']) assert.equal(isAdminShortcutAvailable('/admin/gestao-comercial',{...base,segment:seg}),false,seg);
 assert.equal(isAdminShortcutAvailable('/admin/gestao-comercial',{...base,segment:'retail',role:'staff'}),false);
});
test('atalhos de Beleza exigem o ramo, perfil gestor e módulos ativos',()=>{
 const beauty={...base,segment:'beauty'};
 const route='/admin/beleza?tab=agenda';
 assert.equal(isAdminShortcutAvailable(route,beauty),true);
 assert.equal(isAdminShortcutAvailable(route,base),false);
 assert.equal(isAdminShortcutAvailable(route,{...beauty,role:'staff'}),false);
 assert.equal(isAdminShortcutAvailable(route,{...beauty,modules:['appointments']}),false);
 assert.equal(isAdminShortcutAvailable('/admin/operacao?tab=appointments',beauty),false);
});
test('estado ativo diferencia abas com a mesma rota',()=>{
 assert.equal(isAdminShortcutCurrent('/admin/operacao?tab=clients','/admin/operacao','?tab=appointments'),false);
 assert.equal(isAdminShortcutCurrent('/admin/operacao?tab=clients','/admin/operacao','?tab=clients&edit=1'),true);
 assert.equal(isAdminShortcutCurrent('/admin/operacao','/admin/operacao','?tab=clients'),false);
 assert.equal(isAdminShortcutCurrent('/admin/modulos','/admin/modulos','?tab=rentals'),false);
 assert.equal(isAdminShortcutCurrent('/admin/fitness#treinos','/admin/fitness','','#agenda-fitness'),false);
 assert.equal(isAdminShortcutCurrent('/admin/fitness#treinos','/admin/fitness','','#treinos'),true);
 assert.equal(isAdminShortcutCurrent('/admin','/admin/pedidos',''),false);
});
test('guia cobre rotas administrativas, as oficinas e situações de bloqueio',()=>{
 const app=readFileSync('src/App.tsx','utf8');
 const paths=[...app.matchAll(/<Route path="(\/admin(?:\/[^"]*)?)"/g)].map(m=>m[1]).filter(p=>!['/admin/login','/admin/esqueci-senha','/admin/redefinir-senha','/admin/primeiro-acesso','/admin/fitness/:officeArea'].includes(p));
 for(const path of [...new Set(paths)]){
  const resolved=path.replace(':id','exemplo');
  assert.notEqual(getAdminPageGuide(resolved,'','',base,false,false).title,'Como usar esta tela',path);
 }
 for(const path of Object.values(officePaths)){
  assert.notEqual(getAdminPageGuide(path,'','',{...base,segment:'fitness'},true,false).title,'Como usar esta tela',path);
 }
 for(const {path} of Object.values(printingSections)){
  assert.notEqual(getAdminPageGuide(path,'','',{...base,segment:'printing3d',printingOffice:true},false,true).title,'Como usar esta tela',path);
 }
 assert.match(getAdminPageGuide('/admin','','',{...base,limited:true},false,false).title,/preparação/);
 assert.match(getAdminPageGuide('/admin/financeiro','','',{...base,finance:false},false,false).title,/Disponibilidade/);
 assert.match(getAdminPageGuide('/admin/modulos','?tab=rentals','',{...base,segment:'rentals'},false,false).title,/Locações/);
 assert.match(getAdminPageGuide('/admin/pedidos','','',{...base,segment:'fitness'},true,false).title,/Fitness/);
 assert.match(getAdminPageGuide('/admin/produtos','','',{...base,segment:'printing3d',printingOffice:true},false,true).title,/peças/);
});
