import { test, expect } from '@playwright/test';
for (const width of [320,390,768,1366]) test(`criação, falha e recuperação preservam a ficha em ${width}px`, async ({page}) => {
  await page.setViewportSize({width,height:900});
  await page.goto('/qa/fitness-editor-harness.html');
  await page.getByRole('button',{name:'Criar ficha de treino'}).click();
  await page.getByLabel('Nome da ficha').fill('Treino de teste');
  if(width<=760) await page.getByRole('button',{name:'Adicionar exercício',exact:true}).click();
  await page.getByLabel('Buscar exercício',{exact:true}).fill('Supino reto com barra');
  await page.getByRole('button',{name:'Adicionar Supino reto com barra',exact:true}).click();
  await page.getByRole('button',{name:'Treino B',exact:true}).click();
  await page.getByLabel('Buscar exercício',{exact:true}).fill('Leg press');
  await page.getByRole('button',{name:'Adicionar Leg press',exact:true}).click();
  await page.getByLabel('Repetições de Leg press').fill('10');
  await page.getByText('Orientações e detalhes').click();
  await page.getByLabel('Carga ou esforço',{exact:true}).fill('moderado');
  await page.getByLabel('Instruções',{exact:true}).fill('Movimento controlado');
  await page.getByLabel('Alternativa',{exact:true}).fill('Outra opção');
  await page.getByRole('button',{name:/Treino A/}).click();
  await page.getByLabel('Repetições de Supino reto com barra').fill('8 a 10');
  await page.getByText('Orientações e detalhes').click();
  await page.getByLabel('Carga ou esforço',{exact:true}).fill('moderado');
  await page.getByLabel('Instruções',{exact:true}).fill('Movimento controlado');
  await page.getByLabel('Alternativa',{exact:true}).fill('Outra opção');
  await page.evaluate(()=>sessionStorage.setItem('fail-save','yes'));
  await page.getByRole('button',{name:'Salvar rascunho'}).click();
  await expect(page.getByRole('alert')).toContainText('Falha de teste ao salvar');
  await expect(page.getByLabel('Nome da ficha')).toHaveValue('Treino de teste');
  await page.evaluate(()=>sessionStorage.removeItem('fail-save'));
  await page.getByRole('button',{name:'Salvar rascunho'}).click();
  await expect(page.getByText('Ficha em rascunho salva no servidor.')).toBeVisible();
  await page.getByRole('button',{name:'Revisar e editar'}).click();
  await expect(page.getByLabel('Repetições de Supino reto com barra')).toHaveValue('8 a 10');
  await page.getByText('Orientações e detalhes').click();
  await page.getByText('Músculos, mídia e outros detalhes').click();
  await expect(page.getByRole('button',{name:'Supino reto com barra Peito · 2D'})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:/Treino B/}).click();
  await expect(page.getByLabel('Repetições de Leg press')).toHaveValue('10');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
});


test('adapta uma cópia sem modificar a ficha aprovada', async ({page}) => {
  await page.goto('/qa/fitness-editor-harness.html?approved=1');
  await page.getByRole('button',{name:'Criar cópia para adaptar'}).click();
  await expect(page.getByRole('heading',{name:'Criar ficha de treino'})).toBeVisible();
  await page.getByLabel('Nome da ficha').fill('Ficha adaptada');
  await expect(page.getByLabel('Repetições de Exercício existente')).toHaveValue('10');
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Cancelar'}).click();
  await expect(page.getByRole('heading',{name:'Básico · Ficha aprovada'})).toBeVisible();
});

test('edita séries e descanso do dia com prévia antes de aplicar',async({page})=>{
  await page.setViewportSize({width:390,height:900});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/qa/fitness-editor-harness.html?approved=1');
  await page.getByRole('button',{name:'Criar cópia para adaptar'}).click();
  await page.getByText('Editar séries e descanso em lote',{exact:true}).click();
  await page.getByLabel('Séries para o treino A').fill('4');
  await page.getByLabel('Descanso em segundos para o treino A').fill('45');
  await expect(page.getByText(/→ 4 séries.*→ 45 s/)).toBeVisible();
  await expect(page.getByLabel('Séries de Exercício existente')).not.toHaveValue('4');
  const apply=page.getByRole('button',{name:'Aplicar a 1 exercício(s)'});
  await apply.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Séries de Exercício existente')).toHaveValue('4');
  await expect(page.getByLabel('Descanso de Exercício existente')).toHaveValue('45');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});

async function addExercise(page: import('@playwright/test').Page, name: string, reps = '10') {
  await page.getByLabel('Buscar exercício', { exact: true }).fill(name);
  await page.getByRole('button', { name: `Adicionar ${name}`, exact: true }).click();
  const row = page.locator('.fitness-builder-rows > li').filter({ has: page.getByRole('button', { name: `Reordenar ${name}`, exact: true }) });
  await row.getByLabel(`Repetições de ${name}`).fill(reps);
  await row.getByText('Orientações e detalhes').click();
  await row.getByLabel('Carga ou esforço', { exact: true }).fill('moderado');
  await row.getByLabel('Instruções', { exact: true }).fill('Movimento controlado');
  await row.getByLabel('Alternativa', { exact: true }).fill('Outra opção orientada');
  await row.getByText('Orientações e detalhes').click();
}

for (const width of [390, 1366]) test(`reordena com teclado e preserva os dias ao salvar em ${width}px`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/qa/fitness-editor-harness.html');
  await page.getByRole('button', { name: 'Criar ficha de treino' }).click();
  await page.getByLabel('Nome da ficha').fill('Ficha com dias preservados');
  if (width <= 760) await page.getByRole('button', { name: 'Adicionar exercício', exact: true }).click();
  await addExercise(page, 'Supino reto com barra', '8 a 10');
  await addExercise(page, 'Leg press', '12');
  await page.getByRole('button', { name: 'Treino B', exact: true }).click();
  await addExercise(page, 'Supino inclinado com barra', '15');
  await page.getByRole('button', { name: /Treino A/ }).click();
  const handle = page.getByRole('button', { name: 'Reordenar Supino reto com barra', exact: true });
  await handle.evaluate(element => element.scrollIntoView({ block: 'start' }));
  await handle.focus();
  await handle.press('Space');
  await handle.press('ArrowDown');
  await handle.press('Space');
  const rows = page.locator('.fitness-builder-rows > li');
  await expect(rows.nth(0).getByRole('button', { name: 'Reordenar Leg press', exact: true })).toBeVisible();
  await expect(rows.nth(1).getByLabel('Repetições de Supino reto com barra')).toHaveValue('8 a 10');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(page.getByText('Ficha em rascunho salva no servidor.')).toBeVisible();
  await page.getByRole('button', { name: 'Revisar e editar' }).click();
  await expect(rows.nth(0).getByLabel('Repetições de Leg press')).toHaveValue('12');
  await page.getByRole('button', { name: /Treino B/ }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.getByLabel('Repetições de Supino inclinado com barra')).toHaveValue('15');
  await page.getByRole('button', { name: /Treino A/ }).click();
  await page.getByRole('button', { name: 'Subir Supino reto com barra', exact: true }).click();
  await expect(rows.nth(0).getByLabel('Repetições de Supino reto com barra')).toHaveValue('8 a 10');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
  await page.screenshot({ path: testInfo.outputPath('editor-reordenacao.png'), fullPage: true });
});

test('arrasta somente pela alça e permite cancelar pelo teclado', async ({ page }) => {
  await page.goto('/qa/fitness-editor-harness.html');
  await page.getByRole('button', { name: 'Criar ficha de treino' }).click();
  await page.getByLabel('Nome da ficha').fill('Ficha por arraste');
  await addExercise(page, 'Supino reto com barra');
  await addExercise(page, 'Leg press');
  const rows = page.locator('.fitness-builder-rows > li');
  const handle = page.getByRole('button', { name: 'Reordenar Supino reto com barra', exact: true });
  await handle.scrollIntoViewIfNeeded();
  const start = await handle.boundingBox();
  const target = await rows.nth(1).boundingBox();
  if (!start || !target) throw new Error('Alças do editor indisponíveis.');
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2 + 12);
  await page.mouse.move(start.x + start.width / 2, target.y + target.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(rows.nth(0).getByRole('button', { name: 'Reordenar Leg press', exact: true })).toBeVisible();
  const cancelHandle = page.getByRole('button', { name: 'Reordenar Leg press', exact: true });
  await cancelHandle.focus();
  await cancelHandle.press('Space');
  await cancelHandle.press('ArrowDown');
  await cancelHandle.press('Escape');
  await expect(rows.nth(0).getByLabel('Repetições de Leg press')).toHaveValue('10');
  await rows.nth(0).getByLabel('Repetições de Leg press').fill('11');
  await expect(rows.nth(0).getByLabel('Repetições de Leg press')).toHaveValue('11');
  await expect(page.locator('.fitness-sortable-overlay')).toHaveCount(0);
});

test('validação destaca o nome e leva ao exercício incompleto de outro dia', async ({ page }) => {
  await page.goto('/qa/fitness-editor-harness.html');
  await page.getByRole('button', { name: 'Criar ficha de treino' }).click();
  await page.getByLabel('Nome da ficha').fill('  ');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(page.getByLabel('Nome da ficha')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('Nome da ficha')).toBeFocused();
  await expect(page.getByText('Informe um nome com pelo menos 3 caracteres.')).toBeVisible();
  await page.getByLabel('Nome da ficha').fill('Ficha para revisar');
  await page.getByRole('button', { name: 'Treino B', exact: true }).click();
  await page.getByLabel('Buscar exercício', { exact: true }).fill('Leg press');
  await page.getByRole('button', { name: 'Adicionar Leg press', exact: true }).click();
  await page.getByRole('button', { name: 'Treino A', exact: true }).click();
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(page.getByRole('button', { name: /Treino B/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('alert')).toContainText('Revise Leg press no treino B');
  await expect(page.getByLabel('Carga ou esforço', { exact: true })).toBeVisible();
});


test('alça funciona por toque sem impedir a rolagem dos campos no celular', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 900 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  const page = await context.newPage();
  try {
    await page.goto('http://127.0.0.1:5176/qa/fitness-editor-harness.html');
    await page.getByRole('button', { name: 'Criar ficha de treino' }).click();
    await page.getByLabel('Nome da ficha').fill('Ficha no celular');
    await page.getByRole('button', { name: 'Adicionar exercício', exact: true }).click();
    await addExercise(page, 'Supino reto com barra');
    await addExercise(page, 'Leg press');
    await page.getByRole('button', { name: 'Fechar biblioteca', exact: true }).click();
    const handle = page.getByRole('button', { name: 'Reordenar Supino reto com barra', exact: true });
    await handle.evaluate(element => element.scrollIntoView({ block: 'start' }));
    const start = await handle.boundingBox();
    const target = await page.locator('.fitness-builder-rows > li').nth(1).boundingBox();
    if (!start || !target) throw new Error('Alça móvel indisponível.');
    const cdp = await context.newCDPSession(page);
    const x = Math.round(start.x + start.width / 2), y = Math.round(start.y + start.height / 2);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + 12 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: Math.round(target.y + target.height / 2) }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('.fitness-builder-rows > li').nth(0).getByLabel('Repetições de Leg press')).toBeVisible();
    await expect(handle).toHaveCSS('touch-action', 'none');
    await expect(page.getByLabel('Repetições de Leg press')).toHaveCSS('touch-action', 'auto');
  } finally { await context.close(); }
});

test('modelos prontos, busca flexível, preenchimento rápido, duplicação e cópia de dia funcionam em 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/qa/fitness-editor-harness.html');
  await page.getByRole('button', { name: 'Criar ficha de treino', exact: true }).click();
  await page.getByRole('button', { name: /Full Body · Adaptação/ }).click();
  await expect(page.getByLabel('Nome da ficha')).toHaveValue('Adaptação Full Body');
  await expect(page.getByRole('button', { name: 'Treino A (6)', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Copiar dia para B', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Treino B (6)', exact: true })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Adicionar exercício', exact: true }).click();
  await page.getByLabel('Buscar exercício', { exact: true }).fill('supino barra');
  await page.getByRole('button', { name: 'Adicionar Supino reto com barra', exact: true }).click();
  await expect(page.getByText('Falta detalhe', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Hipertrofia \(3×10–12/ }).click();
  await expect(page.getByText('Falta detalhe', { exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Duplicar Supino reto com barra', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Treino B (8)', exact: true })).toBeVisible();

  await page.getByLabel('Buscar exercício', { exact: true }).fill('Prancha lateral');
  await page.getByRole('button', { name: 'Criar exercício personalizado', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Treino B (9)', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Salvar rascunho', exact: true }).click();
  await expect(page.getByText('Ficha em rascunho salva no servidor.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
});
