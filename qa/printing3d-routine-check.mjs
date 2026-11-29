// Run after building qa/printing3d-harness.html with Vite.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync,mkdirSync} from 'node:fs';
import {resolve,extname} from 'node:path';
const root=resolve('qa/test-results/printing3d-preview');
const server=createServer((req,res)=>{try{const path=resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!path.startsWith(root))throw Error();res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css'})[extname(path)]||'application/octet-stream');res.end(readFileSync(path));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 mkdirSync('qa/test-results/printing3d-routine',{recursive:true});
 for(const width of [390,1366]){
  await page.setViewportSize({width,height:900});
  await page.goto('http://127.0.0.1:'+server.address().port+'/qa/printing3d-harness.html');
  await page.getByRole('heading',{name:'Da ideia à peça pronta'}).waitFor();
  await page.getByRole('heading',{name:'Filamento para os próximos trabalhos'}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await page.screenshot({path:'qa/test-results/printing3d-routine/admin-'+width+'.png',fullPage:true});
  await page.getByRole('button',{name:'Cliente',exact:true}).click();
  await page.getByRole('button',{name:'Pedir impressão personalizada'}).click();
  await page.getByRole('button',{name:'Continuar',exact:true}).click();
  assert.equal(await page.getByLabel('O que você quer imprimir?').isVisible(),true);
  await page.getByLabel('O que você quer imprimir?').fill('Uma caixa com tampa para organizar peças');
  await page.getByRole('button',{name:'Continuar',exact:true}).click();
  await page.getByLabel('Quantidade de peças').fill('3');
  await page.getByLabel('Prazo desejado').fill('2027-02-01T12:00');
  await page.getByRole('button',{name:'Continuar',exact:true}).click();
  await page.getByLabel('Seu nome').fill('Cliente fictício');
  await page.getByLabel('WhatsApp para retorno').fill('11999999999');
  await page.getByRole('heading',{name:'Resumo para a loja'}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await page.screenshot({path:'qa/test-results/printing3d-routine/client-'+width+'.png',fullPage:true});
  await page.getByRole('button',{name:'Enviar projeto para orçamento'}).click();
  await page.getByRole('heading',{name:'Projeto enviado para revisão'}).waitFor();
 }
 assert.deepEqual(errors,[]);console.log('Desktop e mobile: formulário em etapas, validação, envio, planejamento e largura aprovados.');
}finally{await browser?.close();server.close();}
