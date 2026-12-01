import {test,expect} from '@playwright/test';
for(const width of [320,390,768,1366])test(`gráficos, paginação e painel compartilhado em ${width}px`,async({page},info)=>{
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.setViewportSize({width,height:900});await page.goto('/qa/workspace-tools-harness.html');
 const list=page.getByRole('region',{name:'Registros fictícios',exact:true});
 await expect(list.locator('article')).toHaveCount(10);await expect(list.locator('article').first()).toContainText('Registro 26');
 await list.getByRole('button',{name:'Próxima',exact:true}).click();await expect(list.getByRole('status')).toContainText('11–20 de 27');
 await page.getByLabel('Buscar registro').fill('Registro 00');await expect(list.locator('article')).toHaveCount(1);await expect(list.locator('article')).toContainText('Valor 1');
 await page.getByLabel('Buscar registro').clear();await list.getByLabel('Organizar registros').selectOption('amount:asc');await expect(list.locator('article').first()).toContainText('Registro 00');
 await list.getByLabel('Registros por página em Registros fictícios').selectOption('50');await expect(list.locator('article')).toHaveCount(27);
 const training=page.getByRole('region',{name:'Gráficos da evolução do treino'});await training.getByText('Ver valores do gráfico',{exact:true}).click();await expect(training.getByRole('cell',{name:'0 kg',exact:true})).toBeVisible();await expect(training.getByRole('cell',{name:'20 kg',exact:true})).toBeVisible();await expect(training.getByRole('row')).toHaveCount(3);
 await training.getByLabel('O que comparar').selectOption('repetitions');await expect(training.getByRole('cell',{name:'10 repetições',exact:true})).toBeVisible();await expect(training.getByRole('row')).toHaveCount(4);
 await training.getByText('Como o treino foi percebido').click();await expect(training.getByRole('progressbar',{name:'Preciso de orientação'})).toHaveAttribute('value','1');
 const assessment=page.getByRole('region',{name:'Comparação de avaliações liberadas'});await assessment.getByText('Ver valores do gráfico').click();await expect(assessment.getByRole('cell',{name:'30,5 cm',exact:true})).toBeVisible();await expect(assessment.getByRole('cell',{name:'31 cm',exact:true})).toBeVisible();await expect(assessment).not.toContainText('999');await expect(assessment.getByRole('combobox').locator('option')).toHaveCount(1);
 await page.getByRole('button',{name:'Abrir painel de teste'}).click();const dialog=page.getByRole('dialog',{name:'Painel compartilhado'});await expect(dialog).toBeVisible();await dialog.getByLabel('Campo do painel').fill('Preservar tarefa');await dialog.getByRole('button',{name:'Simular operação em andamento'}).click();await page.keyboard.press('Escape');await expect(dialog).toBeVisible();await expect(dialog.getByRole('button',{name:'Fechar painel'})).toBeDisabled();await dialog.getByRole('button',{name:'Terminar operação de teste'}).click();await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(page.getByRole('button',{name:'Abrir painel de teste'})).toBeFocused();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);expect(errors).toEqual([]);
 await page.screenshot({path:info.outputPath(`workspace-tools-${width}.png`),fullPage:true});
});
test('ajuda opcional acompanha só ferramentas visíveis e fecha ao trocar de loja',async({page})=>{
 await page.goto('/qa/workspace-tools-harness.html');await expect(page.locator('.driver-popover')).toHaveCount(0);
 await page.getByRole('button',{name:'Como usar esta tela'}).click();await expect(page.locator('.driver-popover')).toContainText('Encontre pelo que precisa fazer');
 await page.getByRole('button',{name:'Próximo',exact:true}).click();await expect(page.locator('.driver-popover')).toContainText('Reduza a lista por assunto');
 await page.keyboard.press('Escape');await expect(page.locator('.driver-popover')).toHaveCount(0);await expect(page.getByRole('button',{name:'Como usar esta tela'})).toBeFocused();
 await page.getByRole('button',{name:'Como usar esta tela'}).click();await page.evaluate(()=>{(document.querySelector('main>button') as HTMLButtonElement).click();});await expect(page.locator('.driver-popover')).toHaveCount(0);
});
