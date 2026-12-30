import {test, expect} from '@playwright/test';
import {mockBackend, ORDER, store, STORE} from './fixtures';

test('agenda incompleta mantém o painel e permite consultar novamente', async ({page}) => {
  await page.setViewportSize({width:320,height:830});
  await mockBackend(page,{auth:true});
  await page.route('**/rest/v1/food_stores?**', r => r.fulfill({json:[{...store,visual_theme:{businessSegment:'beauty'}}]}));
  await page.route('**/rpc/food_business_status', r => r.fulfill({json:{profile:{store_id:STORE,primary_segment:'beauty'},modules:[]}}));
  let valid = false;
  await page.route('**/rpc/food_beauty_admin_v1', r => r.fulfill({json:valid ? {
    settings:{public_enabled:true,terms:'Termos de teste',lead_minutes:60,hold_minutes:90},
    staff:[],services:[],variants:[],resources:[],rules:[],blocks:[],appointments:[],
    clients:[],supplies:[],leads:[],receipts:[],cash_today:0,payout_today:0,
  } : []}));
  for (const route of ['/admin','/admin/beleza']) {
    valid = false;
    await page.goto(route);
    await expect(page.getByText(/Os dados da agenda estão incompletos/)).toBeVisible();
    await expect(page.locator('.interface-recovery')).toHaveCount(0);
    valid = true;
    await page.getByRole('button',{name:'Tentar novamente',exact:true}).click();
    await expect(page.getByRole('region',{name:'Resumo da agenda'})).toBeVisible();
  }
});

test('reserva exige link completo e repete somente a consulta em caso de resposta inválida',async({page})=>{
  await page.setViewportSize({width:390,height:830});
  await mockBackend(page);
  const actions:string[] = [];
  let valid = false;
  await page.route('**/functions/v1/food-modules-public',r=>{
    actions.push(r.request().postDataJSON().action);
    return r.fulfill({json:valid ? {id:ORDER,code:13,status:'paid',items:[],total_cents:1200,
      charged_cents:1200,paid_cents:1200,refund_due_cents:0,seller_store_id:STORE,pix:null} : []});
  });
  const url = '/modulos/eventos/pedido/'+ORDER;
  await page.goto(url);
  await expect(page.getByRole('alert')).toContainText('link completo');
  expect(actions).toHaveLength(0);
  await page.goto(url+'#key='+'a'.repeat(64));
  await expect(page.getByRole('alert')).toContainText('confirmar os dados');
  await expect(page.locator('.interface-recovery')).toHaveCount(0);
  valid = true;
  await page.getByRole('button',{name:'Consultar novamente'}).click();
  await expect(page.getByRole('heading',{name:'Pedido FW-E13'})).toBeVisible();
  expect(actions.length).toBeGreaterThanOrEqual(2);
  expect(actions.every(action=>action==='get')).toBe(true);
});

test('Escape recolhe as ações do produto e retorna o foco ao botão',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:'reduce'});
  await mockBackend(page,{auth:true});
  await page.goto('/admin/produtos');
  const trigger = page.getByRole('button',{name:'Mais opções de Brigadeiro teste'});
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded','true');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded','false');
});
