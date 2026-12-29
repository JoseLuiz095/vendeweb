import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mockBackend, STORE, ORG, PRODUCT, ORDER, USER } from './fixtures';

async function rentals(page: import('@playwright/test').Page) {
  const backend = await mockBackend(page, { auth: true, enabled: true });
  const asset = { offer_id: PRODUCT, store_id: STORE, organization_id: ORG, maintenance: false, maintenance_notes: '', equipment_name: 'Pula-pula azul', active: true };
  const now = Date.now();
  const reservation = { id: 'c0000000-0000-4000-8000-000000000001', item_id: 'd0000000-0000-4000-8000-000000000001', offer_id: PRODUCT, store_id: STORE, organization_id: ORG,
    starts_at: new Date(now - 86400000).toISOString(), ends_at: new Date(now - 3600000).toISOString(), status: 'reserved',
    deposit_cents: 5000, deposit_reference: 'Manual-001', contract: 'Condições atuais', assembly_checklist: [], return_checklist: [], checked_out_at: null as string | null, checked_out_by: null as string | null,
    returned_at: null as string | null, returned_by: null as string | null, return_notes: '', physical_unit_code: '', checkout_accessories: '', return_accessories: '', equipment_name: asset.equipment_name, order_id: ORDER, order_code: 123, total_cents: 20000, billing_status: 'draft' };
  const events: any[] = [];
  await page.route('**/*.supabase.co/rest/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let value: unknown;
    if (path.endsWith('/food_rental_asset_rows')) value = [asset];
    else if (path.endsWith('/food_rental_operation_rows')) value = [reservation];
    else if (path.endsWith('/food_rental_physical_units')) value = [{ id: PRODUCT, code: 'PULA-01', maintenance: false }];
    else if (path.endsWith('/food_rental_event_logistics')) value = [];
    else if (path.endsWith('/food_rental_events')) value = events;
    else if (path.endsWith('/food_rental_availability_v1')) value = { checked_at: new Date().toISOString(), assets: [{ ...asset, in_use: !!reservation.checked_out_at && !reservation.returned_at, status: asset.maintenance ? 'maintenance' : reservation.returned_at ? 'available' : 'reserved', reservation_ids: [reservation.id] }] };
    else if (path.endsWith('/food_rental_command_v1')) {
      const { p_action, p_data } = route.request().postDataJSON(); backend.writes.push({ url: path, body: { p_action, p_data } });
      if (p_action === 'rental_update') Object.assign(reservation, p_data);
      if (p_action === 'rental_checkout') { reservation.checked_out_at = new Date().toISOString(); reservation.checked_out_by = USER; reservation.physical_unit_code = p_data.unit_code; reservation.checkout_accessories = p_data.accessories; }
      if (p_action === 'rental_return') { reservation.returned_at = new Date().toISOString(); reservation.returned_by = USER; reservation.status = 'returned'; reservation.return_notes = p_data.notes; reservation.return_accessories = p_data.accessories; asset.maintenance = p_data.maintenance; }
      if (p_action === 'rental_asset') { asset.maintenance = p_data.maintenance; asset.maintenance_notes = p_data.notes; }
      events.unshift({ id: events.length + 1, offer_id: PRODUCT, reservation_id: reservation.id, actor_id: USER, occurred_at: new Date().toISOString(), action: 'followup', details: { notes: p_data.notes || 'Registro realizado' } });
      value = { id: reservation.id };
    } else return route.fallback();
    await route.fulfill({ json: value });
  });
  return { ...backend, reservation, asset };
}

for (const width of [320, 390, 768, 1366]) test(`operação de aluguel em ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const state = await rentals(page);
  await page.goto('/admin/modulos?tab=rentals');
  await expect(page.getByRole('heading', { name: 'Operação de aluguel' })).toBeVisible();
  const cards = page.locator('.rental-reservation');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('Saída não registrada');
  await expect(cards).not.toContainText('Devolução atrasada');
  await cards.getByRole('button', { name: 'Abrir reserva', exact: true }).click();
  const detail = page.locator('#rental-reservation-detail');
  await expect(detail).toContainText('R$ 150,00');
  await expect(detail).toContainText('Sinal manual');
  const extra=detail.locator('.rental-secondary-data');
  await expect(extra.locator(':scope > .vw-collapse__trigger')).toHaveAttribute('aria-expanded','false');
  await extra.locator(':scope > .vw-collapse__trigger').click();
  await extra.getByRole('checkbox', { name: 'Equipamento fixado' }).check();
  await detail.getByRole('button', { name: 'Salvar dados e checklists' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Alteração salva' })).toBeVisible();
  await expect(cards).toContainText('Saída não registrada');
  if((await extra.locator(':scope > .vw-collapse__trigger').getAttribute('aria-expanded'))==='true')await extra.locator(':scope > .vw-collapse__trigger').click();
  await detail.getByRole('button', { name: 'Registrar instalação / entrega ou retirada' }).click();
  await detail.getByLabel('Código da unidade').fill('PULA-01');
  await detail.getByLabel('Acessórios na saída').fill('Cabo e lona');
  await detail.getByRole('button', { name: 'Confirmar instalação / saída', exact: true }).press('Enter');
  await expect(detail).toContainText('PULA-01');
  await expect(detail).toContainText('Acessórios na saída: Cabo e lona');
  await expect(cards).toContainText('Devolução atrasada');
  await detail.getByRole('button', { name: 'Registrar recolhimento / devolução', exact: true }).click();
  await detail.getByLabel('Condições observadas no recolhimento / devolução').fill('Cabo danificado');
  await detail.getByLabel('Acessórios devolvidos').fill('Cabo');
  await detail.getByRole('checkbox', { name: 'Encaminhar equipamento para manutenção' }).check();
  await detail.getByRole('button', { name: 'Confirmar recolhimento / devolução', exact: true }).click();
  await expect(cards).toContainText('Devolvida');
  expect(state.reservation.deposit_cents).toBe(5000);
  await expect(detail).toContainText('Acessórios devolvidos: Cabo');
  await expect(detail.getByRole('button', { name: 'Registrar recolhimento / devolução', exact: true })).toHaveCount(0);
  await page.locator('.rental-availability-details > .vw-collapse__trigger').click();
  await page.getByLabel('Início do período').fill('2026-12-10T10:00');
  await page.getByLabel('Término do período').fill('2026-12-10T18:00');
  await page.getByRole('button', { name: 'Consultar no servidor' }).click();
  const availability = page.getByRole('region', { name: 'Disponibilidade consultada' });
  await expect(availability).toContainText('Em manutenção');
  const search = page.getByLabel('Buscar cliente, equipamento ou reserva');
  await search.fill('equipamento inexistente');
  await expect(availability.getByRole('status')).toHaveText('Nenhum equipamento corresponde à busca ou ao filtro selecionado.');
  await search.fill('');
  await expect(availability).toContainText('Em manutenção');
  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  await page.getByLabel('Buscar cliente, equipamento ou reserva').fill('inexistente');
  await expect(cards).toHaveCount(0);
  await page.getByLabel('Buscar cliente, equipamento ou reserva').fill('');
  await expect(cards).toHaveCount(1);
  expect(await page.locator('.rental-workspace').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  if (width === 390) { const audit = await new AxeBuilder({ page }).include('.rental-workspace').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze(); expect(audit.violations).toEqual([]); }
  await page.screenshot({ path: `test-results/rental-${width}.png`, fullPage: true });
});

test('consulta falha sem afirmar disponibilidade e invalida resultado após editar período', async ({ page }) => {
  await rentals(page); await page.goto('/admin/modulos?tab=rentals');
  await page.locator('.rental-availability-details > .vw-collapse__trigger').click();
  await page.getByLabel('Início do período').fill('2026-12-10T10:00'); await page.getByLabel('Término do período').fill('2026-12-10T18:00');
  await page.getByRole('button', { name: 'Consultar no servidor' }).click(); await expect(page.getByRole('region', { name: 'Disponibilidade consultada' })).toBeVisible();
  await page.getByLabel('Término do período').fill('2026-12-11T18:00'); await expect(page.getByRole('region', { name: 'Disponibilidade consultada' })).toHaveCount(0);
  await page.route('**/rpc/food_rental_availability_v1', route => route.fulfill({ status: 403, json: { message: 'Acesso negado.' } }));
  await page.getByRole('button', { name: 'Consultar no servidor' }).click(); await expect(page.getByRole('alert')).toContainText('Acesso negado');
  await expect(page.getByRole('region', { name: 'Disponibilidade consultada' })).toHaveCount(0);
  await page.getByLabel('Término do período').fill('2026-12-10T10:00');
  await expect(page.getByRole('button', { name: 'Consultar no servidor' })).toBeDisabled();
  await expect(page.getByText('Acesso negado.', { exact: true })).toHaveCount(0);
  await page.getByLabel('Término do período').fill('2026-12-10T10:01');
  await page.unroute('**/rpc/food_rental_availability_v1');
  await page.route('**/rpc/food_rental_availability_v1', route => route.fulfill({ json: { checked_at: new Date().toISOString(), assets: [] } }));
  await page.getByRole('button', { name: 'Consultar no servidor' }).press('Enter');
  await expect(page.getByRole('region', { name: 'Disponibilidade consultada' })).toContainText('Nenhum equipamento ativo cadastrado.');
});

test('mostra unidades livres e ignora resposta administrativa de período anterior', async ({ page }) => {
  const state=await rentals(page);
  let calls=0;
  let releaseFirst!:()=>void;
  let signalFirst!:()=>void;
  const firstStarted=new Promise<void>(resolve=>{signalFirst=resolve;});
  const firstGate=new Promise<void>(resolve=>{releaseFirst=resolve;});
  await page.route('**/rpc/food_rental_availability_v1',async route=>{
    const n=++calls;
    if(n===1){signalFirst();await firstGate;}
    await route.fulfill({json:{checked_at:new Date().toISOString(),assets:[{
      ...state.asset,units:2,free_units:n===1?0:1,in_use:false,status:n===1?'reserved':'available',reservation_ids:[]
    }]}});
  });
  try{
    await page.goto('/admin/modulos?tab=rentals');
    await page.locator('.rental-availability-details > .vw-collapse__trigger').click();
    await page.getByLabel('Início do período').fill('2026-12-20T10:00');
    await page.getByLabel('Término do período').fill('2026-12-20T14:00');
    await page.getByRole('button',{name:'Consultar no servidor'}).click();
    await firstStarted;
    await page.getByLabel('Término do período').fill('2026-12-20T18:00');
    await page.getByRole('button',{name:'Consultar no servidor'}).click();
    const result=page.getByRole('region',{name:'Disponibilidade consultada'});
    await expect(result).toContainText('1 de 2 unidades livres');
    const lateResponse=page.waitForResponse(r=>r.url().endsWith('/rpc/food_rental_availability_v1'));
    releaseFirst();
    await lateResponse;
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await expect(result).toContainText('1 de 2 unidades livres');
    await expect(result).not.toContainText('0 de 2 unidades livres');
  }finally{releaseFirst();}
});

test('leitor na saída preenche unidade sem confirmar reserva',async({page})=>{
 await page.setViewportSize({width:390,height:900});
 const state=await rentals(page);
 await page.goto('/admin/modulos?tab=rentals');
 await page.locator('.rental-reservation').getByRole('button',{name:'Abrir reserva',exact:true}).click();
 const detail=page.locator('#rental-reservation-detail');
 await detail.getByRole('button',{name:'Registrar instalação / entrega ou retirada'}).click();
 await detail.getByRole('button',{name:'Ler código'}).click();
 const reader=detail.getByRole('region',{name:'Leitor de código'});
 await reader.getByLabel('Código',{exact:true}).fill('PULA-01');
 await reader.getByRole('button',{name:'Usar código'}).click();
 await expect(detail.getByLabel('Código da unidade')).toHaveValue('PULA-01');
 expect(state.reservation.checked_out_at).toBeNull();
});
