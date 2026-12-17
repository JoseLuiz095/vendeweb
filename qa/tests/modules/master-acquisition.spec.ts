import {test,expect} from '@playwright/test';
import {mockBackend,store} from './fixtures';

for(const width of [390,1366]){
  test(`Admin Master verifica oferta e monitoramento por ramo em ${width}px`,async({page},testInfo)=>{
    await page.setViewportSize({width,height:900});
    await mockBackend(page,{auth:true,master:true});
    await page.route('**/rest/v1/food_platform_settings?*', route=>route.fulfill({json:[{id:1,demo_enabled:true,demo_duration_days:30,demo_warning_days:5}]}));
    await page.route('**/rest/v1/food_stores?*',route=>route.fulfill({json:[{...store,visual_theme:{businessSegment:'printing3d'}}]}));
    await page.goto('/admin-master');
    const offer=page.locator('.master-acquisition-overview');
    await expect(offer).toContainText('30 dias grátis');
    const monitor=page.locator('.master-segment-monitor');
    await monitor.getByRole('searchbox').fill('impress');
    const row=monitor.locator('.master-segment-monitor__row');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('1 cadastradas');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
    await page.screenshot({path:testInfo.outputPath(`master-segmentos-${width}.png`),fullPage:true});
    await row.getByRole('link',{name:/impress/i}).click();
    await expect(page).toHaveURL(/segment=printing3d/);
    await expect(page.getByLabel('Segmento principal')).toHaveValue('printing3d');
  });
}
