import {test,expect} from '@playwright/test';
import {preparationOriginalOperation} from './helpers/preparation-original-operation.js';
import {withSceneControl} from './helpers/scene-controls.js';

for(const layout of ['studio','immersive'])for(const [width,height] of [[1440,900],[760,900],[760,640],[390,640]])test(`${layout} ${width}x${height}: exact tools inspector and dock share operable geometry`,async({page})=>{
 await page.setViewportSize({width,height});const f=await preparationOriginalOperation(page,layout);
 try{
  await f.open();await f.choose();const dock=await f.dock(),tools=page.getByRole('region',{name:'Exact genomic tools',exact:true});
  const label=dock.getByRole('textbox',{name:'Name highlighted DNA annotation',exact:true});await label.fill('Retained layout label');
  await withSceneControl(page,'Toggle properties',async properties=>{if(await properties.getAttribute('aria-pressed')!=='true'){await properties.click();await expect(page.getByRole('dialog',{name:'Scene controls',exact:true})).toHaveCount(0);await expect(page.locator('.inspector.open')).toBeVisible();}});
  await withSceneControl(page,'Toggle properties',async properties=>{await expect(properties).toHaveAttribute('aria-pressed','true');});
  async function hit(button){await button.scrollIntoViewIfNeeded();await expect(button).toBeVisible();expect(await button.evaluate(node=>{const r=node.getBoundingClientRect();return node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})).toBe(true);}
  const heightControl=page.getByRole('slider',{name:'Conventional browser height',exact:true});
  for(const desired of [20,50]){
   await heightControl.focus();await heightControl.press('Home');if(desired===50)await heightControl.press('End');await expect(heightControl).toHaveValue(String(desired));
   const dockBox=await page.locator('.studio-bottom-dock').boundingBox(),toolBox=await tools.boundingBox(),inspectorBox=await page.locator('.inspector.open').boundingBox();expect(dockBox).not.toBeNull();expect(toolBox).not.toBeNull();expect(inspectorBox).not.toBeNull();
   expect(toolBox.y+toolBox.height).toBeLessThanOrEqual(dockBox.y);if(width<=1100){expect(inspectorBox.y+inspectorBox.height).toBeLessThanOrEqual(dockBox.y);expect(toolBox.y+toolBox.height).toBeLessThanOrEqual(inspectorBox.y);expect(toolBox.height).toBeGreaterThanOrEqual(44);expect(inspectorBox.height).toBeGreaterThanOrEqual(44);}
   await hit(tools.getByRole('button',{name:'Select exact interval',exact:true}));await hit(page.getByRole('button',{name:'Close inspector',exact:true}));await hit(page.getByRole('button',{name:'Close sequence dock',exact:true}));await expect(label).toHaveValue('Retained layout label');
  }
  await page.getByRole('button',{name:'Close sequence dock',exact:true}).click();await expect(page.locator('.studio-bottom-dock')).toBeHidden();await withSceneControl(page,'Toggle sequence dock');await expect(label).toHaveValue('Retained layout label');expect(f.receipt.attemptedIds).toEqual([]);
 }finally{f.release();}
});
