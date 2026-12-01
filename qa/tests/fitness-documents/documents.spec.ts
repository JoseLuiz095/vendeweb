import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

for (const width of [320, 390, 1366]) test(`original PDF navegável e zoom sem transbordar a tela em ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/qa/fitness-documents-harness.html');
  await page.getByRole('button', { name: 'Visualizar arquivo original' }).click();
  await expect(page.getByText('Página 1 de 2', { exact: true })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Preparando' })).toHaveCount(0);
  await page.getByText('Ler texto desta página').click();
  await expect(page.getByText('Plano final original pagina 1', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Próxima página' }).click();
  await expect(page.getByText('Plano final original pagina 2', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Aumentar zoom' }).click();
  await expect(page.getByText('125%', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
  await page.screenshot({ path: test.info().outputPath('original-preview.png'), fullPage: true });
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar arquivo original' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('ficha-original.pdf');
  expect((await readFile((await file.path())!)).subarray(0, 8).toString()).toBe('%PDF-1.4');
  await page.getByRole('button', { name: 'Fechar prévia' }).click();
  await expect(page.getByRole('region', { name: 'Arquivo original: Ficha Loja A' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Visualizar arquivo original' })).toBeFocused();
});

test('imagem original abre localmente e mantém download sem conversão', async ({ page }) => {
  await page.goto('/qa/fitness-documents-harness.html?image=1');
  await page.getByRole('button', { name: 'Visualizar arquivo original' }).click();
  const image = page.getByRole('img', { name: /Ficha original: Ficha Loja A/ });
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(1);
  expect(await image.getAttribute('src')).toMatch(/^blob:/);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar arquivo original' }).click();
  expect((await download).suggestedFilename()).toBe('ficha-original.png');
  await page.getByRole('button', { name: 'Fechar prévia' }).click();
  await expect(image).toHaveCount(0);
});

test('o aceite continua necessário para visualizar ou baixar', async ({ page }) => {
  await page.goto('/qa/fitness-documents-harness.html?locked=1');
  await expect(page.getByText('Confirmar que quero receber esta ficha')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Visualizar arquivo original' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Baixar arquivo original' })).toHaveCount(0);
  await page.getByText('Confirmar que quero receber esta ficha').click();
  await page.getByRole('button', { name: 'Visualizar arquivo original' }).click();
  await expect(page.getByText('Página 1 de 2', { exact: true })).toBeVisible();
  await page.getByText('Retirar meu acesso a esta ficha').click();
  await expect(page.getByRole('region', { name: 'Arquivo original: Ficha Loja A' })).toHaveCount(0);
});

test('falha na prévia permite retomar a leitura e preserva download', async ({ page }) => {
  await page.goto('/qa/fitness-documents-harness.html');
  await page.evaluate(() => sessionStorage.setItem('fail-download', 'yes'));
  await page.getByRole('button', { name: 'Visualizar arquivo original' }).click();
  await expect(page.getByRole('alert')).toContainText('Não foi possível abrir a prévia');
  await expect(page.getByRole('button', { name: 'Baixar arquivo original' })).toBeEnabled();
  await page.evaluate(() => sessionStorage.removeItem('fail-download'));
  await page.getByRole('button', { name: 'Tentar abrir novamente' }).click();
  await expect(page.getByText('Página 1 de 2', { exact: true })).toBeVisible();
});

test('troca de loja ignora uma resposta antiga e fecha o original', async ({ page }) => {
  await page.goto('/qa/fitness-documents-harness.html?deferred=1');
  await page.getByRole('button', { name: 'Visualizar arquivo original' }).click();
  await expect(page.getByText('Abrindo arquivo original…')).toBeVisible();
  await page.getByRole('button', { name: 'Trocar loja de teste' }).click();
  await page.getByRole('button', { name: 'Concluir consulta antiga' }).click();
  await expect(page.getByRole('heading', { name: 'Ficha Loja B' })).toBeVisible();
  await expect(page.getByRole('region', { name: /Arquivo original:/ })).toHaveCount(0);
  await expect(page.locator('canvas')).toHaveCount(0);
});

test('PDF exportado preserva dias, prescrição, autoria e identificação de rascunho', async ({ page }) => {
  await page.goto('/qa/fitness-documents-harness.html');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar ficha em PDF' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Treino de teste completo.pdf');
  const path = (await file.path())!;
  const text = await page.evaluate(bytes => (window as Window & { readExportedPdf: (bytes: number[]) => Promise<string> }).readExportedPdf(bytes), Array.from(await readFile(path)));
  for (const content of ['RASCUNHO', 'Personal de teste', 'CREF 00000', 'Treino A', 'Treino G', '8 a 10', '45s', 'Alternativa preservada.', 'Nota do profissional.']) expect(text).toContain(content);
});
