import {test,expect} from '@playwright/test';

test('both mobile layouts keep menu, layout choice and search within the header',async({page})=>{
  await page.request.post('/api/auth/guest',{data:{}});
  await page.request.post('/api/workspaces',{data:{name:'Mobile chrome acceptance'}});
  await page.addInitScript(()=>localStorage.setItem('biolens:hints-dismissed','1'));
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  const header=page.locator('.topbar');
  await expect(header).toBeVisible();
  for(const width of [390,720]){
    await page.setViewportSize({width,height:844});
    for(const layout of ['Studio','Immersive']){
      await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();
      await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());
      const bounds=await header.boundingBox();
      const controls=header.locator('.studio-menubar summary, .layout-switch button, .search-form input');
      expect(await controls.count()).toBeGreaterThan(5);
      for(const control of await controls.all()){
        await expect(control).toBeVisible();
        const box=await control.boundingBox();
        expect(box.y,await control.textContent()).toBeGreaterThanOrEqual(0);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x+box.width).toBeLessThanOrEqual(width+1);
        expect(box.y+box.height).toBeLessThanOrEqual(bounds.y+bounds.height+1);
      }
      const file=header.locator('.studio-menu > summary').filter({hasText:/^File$/});
      await file.focus();await file.press('Enter');
      await expect(page.getByRole('button',{name:'New DNA workspace',exact:true})).toBeVisible();
      await file.press('Enter');
      const context=page.locator('.genome-context'),contextBox=await context.boundingBox(),sceneBox=await page.locator('.scene canvas').boundingBox();
      await expect(context).not.toHaveAttribute('open','');
      expect(contextBox.y+contextBox.height).toBeLessThanOrEqual(sceneBox.y+(layout==='Studio'?120:165));
      expect(contextBox.x+contextBox.width).toBeLessThanOrEqual(width);
      await context.locator('summary').click();await expect(context).toHaveAttribute('open','');
      await expect(context.getByRole('button',{name:'Open genome tracks',exact:true})).toBeVisible();
      await context.locator('summary').click();
    }
  }
});
