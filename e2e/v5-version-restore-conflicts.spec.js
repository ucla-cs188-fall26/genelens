import {test,expect} from '@playwright/test';
import {createRestoreFixture,restoreJSON,installRestoreResume,openRestorePreview} from './helpers/version-restore-fixture.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';

async function remoteEditor(browser,baseURL,page,fixture){
 const context=await browser.newContext({baseURL,viewport:page.viewportSize()});
 try{await restoreJSON(await context.request.post('/api/auth/guest',{data:{}}));const invite=await restoreJSON(await page.request.post(`/api/workspaces/${fixture.work.id}/invite`,{data:{role:'editor'}}));await restoreJSON(await context.request.post('/api/join',{data:{invite:invite.invite}}));return context;}catch(error){await context.close();throw error;}
}
async function observe(page,id){
 const posts=[],errors=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname===`/api/workspaces/${id}/events`&&request.postDataJSON()?.type==='restore')posts.push(request.postDataJSON());});
 await page.addInitScript(()=>{window.restoreConflictSuccess=[];const start=()=>new MutationObserver(records=>{const texts=[];for(const record of records){if(record.oldValue)texts.push(record.oldValue);for(const node of record.addedNodes)texts.push(node.textContent||'');}for(const node of document.querySelectorAll('.notice,.toast,[role="alert"]'))texts.push(node.textContent||'');for(const text of texts)if(text.includes('Version restored as a new revision.'))window.restoreConflictSuccess.push(text);}).observe(document.documentElement,{subtree:true,childList:true,characterData:true,characterDataOldValue:true});if(document.documentElement)start();else document.addEventListener('DOMContentLoaded',start,{once:true});});
 return {posts,errors};
}
async function ready(page,fixture,layout){await installRestoreResume(page,fixture,layout);await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas').first()).toHaveAttribute('data-interaction-ready','true');await expectWorkspaceSaved(page,layout);}

for(const layout of ['studio','immersive']){
 test(`${layout}: a genuine remote head makes an open Restore preview stale before issue`,async({page,browser,baseURL},testInfo)=>{
  const fixture=await createRestoreFixture(page.request),remote=await remoteEditor(browser,baseURL,page,fixture),seen=await observe(page,fixture.work.id);
  try{
   await ready(page,fixture,layout);const preview=await openRestorePreview(page,fixture.targetRevision),readout=await preview.textContent();await expect(preview.getByRole('button',{name:'Confirm restoration',exact:true})).toBeEnabled();
   const head=await fixture.post('rename',{name:'SIMULATED remote before Restore'},remote.request);
   await expect(preview.getByRole('status')).toContainText('no longer current');await expect(preview.getByRole('button',{name:'Confirm restoration',exact:true})).toBeDisabled();
   expect(await preview.textContent()).toContain(readout.match(/previewed at revision \d+/)[0]);expect(seen.posts).toEqual([]);expect((await fixture.read()).events.filter(event=>event.type==='restore')).toEqual([]);expect((await fixture.read()).state.sequence).toBe(head.state.sequence);expect(await page.evaluate(()=>window.restoreConflictSuccess)).toEqual([]);expect(seen.errors).toEqual([]);
   await testInfo.attach('restore-stale-preview',{body:await page.screenshot({path:testInfo.outputPath('restore-stale-preview.png')}),contentType:'image/png'});await preview.getByRole('button',{name:'Cancel restoration',exact:true}).click();
  }finally{await testInfo.attach('restore-before-issue',{body:JSON.stringify({layout,posts:seen.posts,errors:seen.errors,qualification:'Real separately invited editor, original server action/socket/head delivery; no simulated role or source state.'}),contentType:'application/json'});await remote.close();}
 });

 test(`${layout}: an issued Restore gets a genuine stale-head409 and requires fresh review`,async({page,browser,baseURL},testInfo)=>{
  const fixture=await createRestoreFixture(page.request),remote=await remoteEditor(browser,baseURL,page,fixture),seen=await observe(page,fixture.work.id);let release,releaseHead,held=false,claimed=false,holdHead=true,heldReads=0,phase='setup';const gate=new Promise(resolve=>{release=resolve;}),headGate=new Promise(resolve=>{releaseHead=resolve;}),pattern=`**/api/workspaces/${fixture.work.id}/events`,headPattern=url=>[`/api/workspaces/${fixture.work.id}`,`/api/workspaces/${fixture.work.id}/event`].includes(url.pathname);
  await page.route(pattern,async route=>{const request=route.request();if(!claimed&&request.method()==='POST'&&request.postDataJSON()?.type==='restore'){claimed=true;held=true;await gate;}await route.continue();});
  // Delay real notification GET delivery while the issued POST reaches the
  // server. Otherwise correct client retirement can cancel it before any409.
  await page.route(headPattern,async route=>{if(held&&holdHead&&route.request().method()==='GET'){heldReads++;await headGate;}await route.continue();});
  try{
   await ready(page,fixture,layout);phase='preview';let preview=await openRestorePreview(page,fixture.targetRevision);await expect(preview.getByRole('button',{name:'Confirm restoration',exact:true})).toBeEnabled();phase='issue';await preview.getByRole('button',{name:'Confirm restoration',exact:true}).click();await expect.poll(()=>held).toBe(true);
   phase='remote-head';const remoteHead=await fixture.post('rename',{name:'SIMULATED remote issued Restore conflict'},remote.request);expect(seen.posts).toHaveLength(1);expect(seen.posts[0].revision).toBeLessThan(remoteHead.revision);
   phase='await-real409';const response=page.waitForResponse(value=>value.request().method()==='POST'&&new URL(value.url()).pathname===`/api/workspaces/${fixture.work.id}/events`&&value.request().postDataJSON()?.id===seen.posts[0].id);release();const rejected=await response;expect(rejected.status()).toBe(409);holdHead=false;releaseHead();phase='verify-refusal';
   await expect(preview).toBeVisible();await expect(preview.getByRole('status')).toContainText('no longer current');await expect(preview.getByRole('button',{name:'Confirm restoration',exact:true})).toBeDisabled();
   const unchanged=await fixture.read();expect(unchanged.events.filter(event=>event.type==='restore')).toEqual([]);expect(unchanged.state).toEqual(remoteHead.state);expect(await page.evaluate(()=>window.restoreConflictSuccess)).toEqual([]);expect(seen.posts).toHaveLength(1);expect(seen.errors).toEqual([]);
   await testInfo.attach('restore-real409',{body:await page.screenshot({path:testInfo.outputPath('restore-real409.png')}),contentType:'image/png'});
   await preview.getByRole('button',{name:'Cancel restoration',exact:true}).click();await page.getByRole('region',{name:'Historical playback',exact:true}).getByRole('button',{name:'Return to live',exact:true}).click();await expectWorkspaceSaved(page,layout);
   preview=await openRestorePreview(page,fixture.targetRevision);await expect(preview.getByRole('button',{name:'Confirm restoration',exact:true})).toBeEnabled();await preview.getByRole('button',{name:'Confirm restoration',exact:true}).click();await expect(preview).toHaveCount(0);await expectWorkspaceSaved(page,layout);
   expect(seen.posts).toHaveLength(2);const saved=await fixture.read(),restores=saved.events.filter(event=>event.type==='restore');expect(restores).toHaveLength(1);expect(restores[0].id).toBe(seen.posts[1].id);expect(saved.state.sequence).toBe(fixture.target.state.sequence);expect(seen.errors).toEqual([]);
  }finally{release();releaseHead();await testInfo.attach('restore-issued-conflict',{body:JSON.stringify({layout,phase,claimed,held,heldReads,posts:seen.posts,errors:seen.errors,qualification:'First original restore transport and real notification GET delivery held; genuine remote commit and server409, then explicit fresh review. No fabricated source/response or automatic retry.'}),contentType:'application/json'});await page.unroute(pattern).catch(()=>{});await page.unroute(headPattern).catch(()=>{});await remote.close();}
 });
}
