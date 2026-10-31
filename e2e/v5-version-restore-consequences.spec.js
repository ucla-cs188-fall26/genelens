import {test,expect} from '@playwright/test';
import {replay} from '../shared/model.js';
import {createRestoreFixture,installRestoreResume,openRestorePreview} from './helpers/version-restore-fixture.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';

test.afterEach(async({page},testInfo)=>{await testInfo.attach('history-native-input-diagnostic',{body:JSON.stringify(await page.evaluate(()=>window.restoreHistoryKeys||[]).catch(()=>[])),contentType:'application/json'});});

for(const layout of ['studio','immersive'])test(`${layout}: explicit Restore creates one new revision with original full consequences and no computation`,async({page},testInfo)=>{
 const fixture=await createRestoreFixture(page.request),{work,target,targetRevision}=fixture;
 await installRestoreResume(page,fixture,layout);
 const jobs=[],errors=[],restorePosts=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('request',request=>{const path=new URL(request.url()).pathname;if(request.method()!=='POST')return;if(/^\/api\/(?:optimize|research|train|generate)(?:\/|$)/.test(path)||/\/(?:train|generate)$/.test(path))jobs.push(path);if(path===`/api/workspaces/${work.id}/events`&&request.postDataJSON()?.type==='restore')restorePosts.push(request.postDataJSON());});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas').first()).toHaveAttribute('data-interaction-ready','true');await expectWorkspaceSaved(page,layout);
 const before=await fixture.read();expect(replay(before.initial,before.events,targetRevision)).toEqual(target.state);
 let preview=await openRestorePreview(page,targetRevision);
 const previewHead=await fixture.read(),interveningViews=previewHead.events.slice(before.events.length);expect(interveningViews.every(event=>event.type==='view'&&event.userId===fixture.user.id)).toBe(true);
 await expect(preview).toContainText(`previewed at revision ${previewHead.revision}`);await expect(preview).toContainText(`Restore revision ${targetRevision} as a new revision`);await expect(preview).toContainText('Existing history and named versions will remain available');await expect(preview).toContainText('External analyses will not run again');await expect(preview).toContainText('Working DNA will change.');
 await expect(preview).toContainText('SIMULATED-restore-later');await expect(preview).toContainText('SIMULATED-restore-original');
 const dna=preview.getByRole('textbox',{name:'Restored DNA preview (first 1,000 bases)',exact:true});await expect(dna).toHaveValue(target.state.sequence.slice(0,1000));await expect(dna).not.toBeEditable();expect(target.state.sequence.length).toBe(1008);
 const fieldBox=await dna.boundingBox(),captionBox=await preview.locator('.restore-dna-preview > span').boundingBox(),labelBox=await preview.locator('.restore-dna-preview').boundingBox();expect(fieldBox).not.toBeNull();expect(captionBox).not.toBeNull();expect(labelBox).not.toBeNull();expect(captionBox.y+captionBox.height+4).toBeLessThanOrEqual(fieldBox.y);expect(Math.abs(fieldBox.width-labelBox.width)).toBeLessThanOrEqual(2);
 for(const name of ['Cancel restoration','Confirm restoration']){const box=await preview.getByRole('button',{name,exact:true}).boundingBox();expect(box).not.toBeNull();expect(box.height).toBeGreaterThanOrEqual(44);}
 await dna.focus();await dna.press('Control+a');expect(await dna.evaluate(node=>[node.selectionStart,node.selectionEnd])).toEqual([0,1000]);await expect(dna).toHaveValue(target.state.sequence.slice(0,1000));
 const list=preview.locator('dl');await expect(list).toContainText('Genomic annotations');await expect(list).toContainText(`${before.state.annotations.length} at preview`);await expect(list).toContainText(`${target.state.annotations.length} in the selected version`);await expect(list).toContainText('View sketches');await expect(list).toContainText('saved tracks, view and analysis metadata');
 await preview.getByRole('button',{name:'Cancel restoration',exact:true}).click();await expect(preview).toHaveCount(0);expect(restorePosts).toEqual([]);const canceled=await fixture.read();expect(canceled.events.filter(event=>event.type==='restore')).toEqual([]);expect(canceled.state.sequence).toBe(before.state.sequence);
 preview=await openRestorePreview(page,targetRevision);const reviewed=await fixture.read();await expect(preview.getByRole('button',{name:'Confirm restoration',exact:true})).toBeEnabled();
 await testInfo.attach('restore-consequence-preview',{body:await page.screenshot({path:testInfo.outputPath('restore-consequence-preview.png')}),contentType:'image/png'});
 await preview.getByRole('button',{name:'Confirm restoration',exact:true}).click();await expect(preview).toHaveCount(0);await expectWorkspaceSaved(page,layout);
 const after=await fixture.read(),restores=after.events.filter(event=>event.type==='restore');expect(restorePosts).toHaveLength(1);expect(restorePosts[0]).toMatchObject({type:'restore',payload:{revision:targetRevision}});expect(restores).toHaveLength(1);const restored=restores[0],position=after.events.findIndex(event=>event.id===restored.id);
 expect(position).toBe(reviewed.events.length);expect(after.events.slice(0,position)).toEqual(reviewed.events);expect(restored.id).toBe(restorePosts[0].id);expect(restored.payload.revision).toBe(targetRevision);expect(restored.payload.state).toEqual(target.state);
 const accepted=replay(after.initial,after.events,position+1);expect(accepted).toEqual({...target.state,versionBookmarks:reviewed.state.versionBookmarks});expect(after.state.versionBookmarks).toEqual(reviewed.state.versionBookmarks);
 // The original UI may issue subsequent presentation VIEWs. They cannot change
 // scientific/restored records or erase the exact accepted restore event.
 for(const key of ['genome','chrom','start','end','sequence','reference','tracks','annotations','freeformAnnotations','analyses','researchRuns'])expect(after.state[key],key).toEqual(accepted[key]);
 expect(after.events.slice(position+1).every(event=>['view','selection'].includes(event.type))).toBe(true);
 await expect(page.locator('[data-current-location]')).toHaveAttribute('title','Working DNA \u00b7 custom \u00b7 SIMULATED / SIMULATED-restore-original:1,001\u20131,096 \u00b7 + strand');await expect(page.locator('.scene canvas').first()).toHaveAttribute('data-interaction-ready','true');expect(jobs).toEqual([]);expect(errors).toEqual([]);const ledger=await (await page.request.get(`/api/workspaces/${work.id}/computation-policies`)).json();expect(ledger.runs).toEqual([]);
 await testInfo.attach('restore-consequences',{body:JSON.stringify({layout,scope:'Real server original replay/actions and native UI; SIMULATED recorded result, no scientific execution claim.',targetRevision,previewHeadRevision:previewHead.revision,interveningViews,reviewedRevision:reviewed.revision,acceptedRevision:position+1,finalRevision:after.revision,restorePosts,restored,bookmarks:after.state.versionBookmarks,jobs,errors}),contentType:'application/json'});await testInfo.attach('restore-consequence-result',{body:await page.screenshot({path:testInfo.outputPath('restore-consequence-result.png')}),contentType:'image/png'});
});
