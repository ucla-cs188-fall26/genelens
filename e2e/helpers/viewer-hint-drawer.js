import {expect} from '@playwright/test';
import {measureTooltipDrawerPaint} from './tooltip-drawer-paint.js';
import {expectWorkspaceSaved} from './workspace-save-status.js';

/** Additive original keyboard journey after the scientific result gates. */
export async function inspectViewerHintBesideDrawer({page,testInfo,layout,read,canvas,originalCanvas,userId}){
 const before=await read(),drawer=page.locator('.tool-drawer:visible'),scene=page.getByRole('region',{name:'3D genome viewport',exact:true});await expect(drawer).toHaveCount(1);
 // Give the original Reset action a nonvacuous, genuine local VIEW to undo.
 const rotation=page.getByRole('slider',{name:'Rotate DNA',exact:true});await expect(rotation).toBeVisible();await rotation.focus();await rotation.press('Home');await expectWorkspaceSaved(page,layout);await expect.poll(async()=>(await read()).state.view.rotation).not.toBe(0);const rotated=await read();
 // Same actual Tab route as the existing chromosome-popup keyboard contract.
 // Do not infer :focus-visible from programmatic scene.focus().
 await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();let tabSteps=0;
 while(tabSteps<80&&!await scene.evaluate(node=>document.activeElement===node)){await page.keyboard.press('Tab');tabSteps++;}
 await expect(scene).toBeFocused();expect(await scene.evaluate(node=>node.matches(':focus-visible'))).toBe(true);
 const hint=page.locator('#viewer-keyboard-hint'),reset=hint.getByRole('button',{name:'Reset navigation view',exact:true});await expect(hint).toBeVisible();await expect(reset).toBeEnabled();
 const paint=await measureTooltipDrawerPaint(hint),resetPaint=await reset.evaluate(node=>{const r=node.getBoundingClientRect(),s=getComputedStyle(node),top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {rect:{left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height},visible:s.visibility==='visible'&&s.display!=='none'&&Number(s.opacity)>0,inViewport:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,hit:top===node||node.contains(top)};});
 // Attach the actual failure evidence before any assertion or state-changing Reset.
 await testInfo.attach('viewer-hint-open-drawer-paint',{body:JSON.stringify({layout,tabSteps,paint,reset:resetPaint}),contentType:'application/json'});await testInfo.attach('viewer-hint-open-drawer',{body:await page.screenshot({path:testInfo.outputPath('viewer-hint-open-drawer.png')}),contentType:'image/png'});
 expect(paint.drawers.length).toBeGreaterThan(0);expect(paint.text).toContain('Viewer focused:');expect(paint.text).toContain('Reset navigation view');expect(paint.totalGlyphs).toBe(paint.glyphs.length);expect(paint.clippedGlyphs).toEqual([]);expect(paint.covered,'Original viewer guidance and Reset must not paint behind the deliberately open original drawer').toEqual([]);expect(paint.after).toEqual(paint.tooltip);expect(paint.restoredPointerEvents).toBe(paint.originalPointerEvents);expect(resetPaint.visible).toBe(true);expect(resetPaint.inViewport).toBe(true);expect(resetPaint.hit).toBe(true);
 await page.keyboard.press('Tab');await expect(reset).toBeFocused();await expect(hint).toBeVisible();await reset.press('Enter');await expectWorkspaceSaved(page,layout);await expect.poll(async()=>(await read()).state.view.rotation).toBe(0);const after=await read();expect(after.state.view.camera).toBeNull();expect(after.state.view.center).toBe(rotated.state.view.center);expect(after.state.view.span).toBe(rotated.state.view.span);
 for(const key of Object.keys(before.state).filter(key=>key!=='view'))expect(after.state[key],key).toEqual(before.state[key]);expect(after.events.slice(0,before.events.length)).toEqual(before.events);expect(after.events.slice(before.events.length).every(event=>event.type==='view'&&event.userId===userId)).toBe(true);expect(await canvas.evaluate((node,old)=>node===old&&node.isConnected,originalCanvas)).toBe(true);
 await testInfo.attach('viewer-hint-reset-consequence',{body:JSON.stringify({layout,before:before.state.view,rotated:rotated.state.view,after:after.state.view,ownViewEvents:after.events.slice(before.events.length).map(event=>({type:event.type,userId:event.userId,payload:event.payload})),scope:'Explicit native rotation and keyboard Reset after all original immutable science/result gates. No source or scientific edits.'}),contentType:'application/json'});
}
