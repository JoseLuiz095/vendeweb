import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const compile=path=>ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const url=code=>`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const brand=url(compile('src/lib/brand.ts'));
const routes=url(compile('src/utils/storefrontRoute.ts').replace('../lib/brand',brand));
const api=await import(url(compile('src/marketing/offerMarketing.ts').replace('../utils/storefrontRoute',routes)));
const telemetry=await import(url(compile('src/marketing/campaignVisitsApi.ts').replace('../lib/supabaseRest',url('export const restFetch=async()=>({});'))));
const store={id:'store-a',slug:'doce-lua'},product={id:'product-a',storeId:'store-a',slug:'bolo',name:'Bolo',description:'Descrição pública',price:30,promotionalPrice:25,active:true,stockStatus:'available',availabilityStatus:'available',imageUrl:'https://example.invalid/bolo.png',madeToOrder:false,optionGroups:[]};
test('material usa preço promocional e destino do produto, sem tokens do admin',()=>{
 const source=api.productMarketingSource(product,store,'https://www.vendeweb.com.br');
 assert.equal(source.price,25);assert.equal(source.url,'https://www.vendeweb.com.br/doce-lua/produto/bolo');
 assert.deepEqual(Object.keys(source).sort(),['conditions','description','id','imageUrl','kind','name','price','storeId','url'].sort());
});
test('oferta de outra loja, oculta ou indisponível não vira material compartilhável',()=>{
 for(const patch of [{storeId:'other'},{active:false},{availabilityStatus:'sold_out'},{stockStatus:'unavailable'},{price:NaN,promotionalPrice:undefined}])assert.throws(()=>api.productMarketingSource({...product,...patch},store),/loja|publicado|preço/);
});
test('encomenda por gramatura nunca recebe preço fixo falso na arte',()=>{
 const source=api.productMarketingSource({...product,partyOrderConfig:{enabled:true}},store);
 assert.equal(source.price,null);assert.match(api.marketingCaption(source,'Doce Lua',source.url),/Consulte o valor na oferta/);
});
test('campanha acrescenta apenas UUID, não título nem parâmetros sensíveis',()=>{
 const source={...api.productMarketingSource(product,store),url:'https://www.vendeweb.com.br/doce-lua/produto/bolo?token=secret&email=private#detalhes'};
 const link=api.marketingLink(source,{id:'11000000-0000-4000-8000-000000000001',title:'Título potencialmente pessoal'}),parsed=new URL(link);
 assert.deepEqual([...parsed.searchParams.keys()],['vw_campaign']);assert.equal(parsed.hash,'#detalhes');
 assert(!link.includes('secret'));assert(!link.includes('private'));assert(!link.includes('Título'));
 assert.throws(()=>api.marketingLink(source,{id:'email@invalid',title:'x'}),/Campanha inválida/);
 assert.throws(()=>api.marketingLink({...source,url:'javascript:alert(1)'}),/Destino público inválido/);
});
test('serviço usa projeção comercial e âncora própria, sem conteúdo clínico',()=>{
 const id='22000000-0000-4000-8000-000000000001',source=api.serviceMarketingSource({id,name:'Consulta',description:'Atendimento individual',price_cents:12500,patient:'não copiar'},store,'https://www.vendeweb.com.br');
 assert.equal(source.price,125);assert.equal(new URL(source.url).hash,`#servico-${id}`);assert(!('patient' in source));
});
test('dimensões de exportação são explícitas por formato',()=>{
 assert.deepEqual(api.marketingFormatSize.feed,{width:1080,height:1350,label:'Feed · 1080 × 1350'});
 assert.deepEqual(api.marketingFormatSize.story,{width:1080,height:1920,label:'Story · 1080 × 1920'});
});
test('identificação de campanha só usa UUID explícito da URL atual',()=>{
 assert.equal(telemetry.campaignFromSearch('?vw_campaign=30000000-0000-4000-8000-000000000001'),'30000000-0000-4000-8000-000000000001');
 for(const query of ['', '?vw_campaign=nome@email.com','?campaign=30000000-0000-4000-8000-000000000001','?vw_campaign=invalid&name=private'])assert.equal(telemetry.campaignFromSearch(query),null);
});
