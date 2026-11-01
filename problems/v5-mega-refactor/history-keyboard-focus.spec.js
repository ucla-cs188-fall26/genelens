import {test,expect} from '@playwright/test';
import {ownedReferenceLoadingFixture} from '../../e2e/helpers/owned-reference-loading-fixture.js';
for(const layout of ['studio','immersive'])test(`${layout}: native revision keys continue when recorded panel replaces the timeline`,async({page},info)=>{
 const fixture=await ownedReferenceLoadingFixture(page,layout);let work=await fixture.read();
 const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'view',payload:{panel:'history'}}});expect(response.ok()).toBe(true);work=(await response.json()).workspace;
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 const opened=page.waitForResponse(response=>response.request().method()==='POST'&&new URL(response.url()).pathname===`/api/workspaces/${work.id}/events`&&response.request().postDataJSON()?.type==='view');
 await page.getByRole('button',{name:'Open history timeline',exact:true}).click();expect((await opened).ok()).toBe(true);work=await fixture.read();
 const timeline=page.locator('.history-panel input[aria-label="History revision"]');await expect(timeline).toBeVisible();await timeline.press('Home');
 const playback=page.getByRole('region',{name:'Historical playback'}),revision=playback.getByRole('slider',{name:'History revision',exact:true});
 await expect(playback).toContainText('Revision 0 of');await expect(revision).toBeFocused();
 await page.keyboard.press('ArrowRight');await expect(playback).toContainText('Revision 1 of');await expect(revision).toBeFocused();
 const after=await fixture.read();expect(after.revision).toBe(work.revision);expect(after.state).toEqual(work.state);expect(after.events).toEqual(work.events);
 await page.screenshot({path:info.outputPath('native-history-keyboard-focus.png')});
});
