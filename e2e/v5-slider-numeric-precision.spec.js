import {test as base,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {researchExamples} from '../shared/research-examples.js';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';


const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
// Two real guest authentications per worker; cases reuse cookies only. Every
// case retains a fresh page/context, workspace and actual viewer invitation.
const test=base.extend({actors:[async({playwright},use,workerInfo)=>{
 const baseURL=workerInfo.project.use.baseURL,ownerRequest=await playwright.request.newContext({baseURL}),viewerRequest=await playwright.request.newContext({baseURL});
 try{const authenticate=async request=>{const {user}=await json(await request.post('/api/auth/guest',{data:{}}));return {user,cookies:(await request.storageState()).cookies};};const owner=await authenticate(ownerRequest),viewer=await authenticate(viewerRequest);expect(owner.user.id).not.toBe(viewer.user.id);await use({owner,viewer,ownerRequest});}finally{await viewerRequest.dispose();await ownerRequest.dispose();}
},{scope:'worker'}]});

async function openPrecision(surface,label){
 const field=surface.getByRole('textbox',{name:label,exact:true}),details=surface.locator('details:has(input[aria-label='+JSON.stringify(label)+'])');await expect(details).toHaveCount(1);await expect(details).not.toHaveAttribute('open','');await details.locator(':scope > summary').click();await expect(details).toHaveAttribute('open','');await expect(field).toBeVisible();return field;
}
async function draftKeys(field,original,next,assertUnchanged){
 await expect(field).toHaveValue(original);
 for(const raw of ['','-']){await field.fill(raw);await field.press('Enter');await expect(field).toHaveValue(raw);await assertUnchanged();await field.press('Escape');await expect(field).toHaveValue(original);}
 await field.fill(next);await field.press('Control+Enter');await expect(field).toHaveValue(next);await assertUnchanged();await field.press('Enter');
}

for(const layout of ['studio','immersive'])for(const surface of ['dock height','History panel revision','Historical playback revision','History comparison operand','recorded Research read'])test(`${layout}: ${surface} has owned numeric slider precision without scientific execution`,async({page,actors},testInfo)=>{
 const request=actors.ownerRequest;let work=await json(await request.post('/api/workspaces',{data:{name:'SIMULATED slider precision '+surface}}));
 const event=async(type,payload)=>{work=(await json(await request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;};
 await event('load',{genome:'custom',chrom:'SIMULATED-slider-precision',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]});
 await event('view',{panel:'history',center:32,span:72});await event('view',{panel:'history',center:40,span:72});
 let recorded=null;
 if(surface==='recorded Research read'){
  const input=structuredClone(researchExamples.nanopore),result={status:'Recorded synthetic slider fixture',limitations:'Synthetic recorded UI data; no scientific execution or validated biology.',metrics:{},synthetic_reference:{sequence:'ACGT'},reads:[{time:0,accepted:true,decision:{ordinal:1}},{time:1,accepted:false,decision:{ordinal:2}},{time:2,accepted:true,decision:{ordinal:3}}],hypotheses:[]},manifest=finishAnalysisRun(await createAnalysisRun({module:'nanopore',input,workspaceId:work.id,scope:'scenario',valueKind:'simulated'}),'completed',{output:result});
  await event('research',{kind:'nanopore',input,result,manifest});recorded={input,result,manifest};
 }
 const readonly=surface!=='dock height',actor=readonly?actors.viewer:actors.owner;
 if(readonly){const invitation=await json(await request.post(`/api/workspaces/${work.id}/invite`,{data:{role:'viewer'}}));await page.context().addCookies(actor.cookies);await json(await page.request.post('/api/join',{data:{invite:invitation.invite}}));}else await page.context().addCookies(actor.cookies);
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false,dockHeight:28},immersive:{dockOpen:false,dockHeight:28}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));},{actor:actor.user.id,id:work.id,layout});
 const posts=[],errors=[];let overflow=false;
 page.on('request',request=>{if(request.method()==='POST'){if(posts.length>=64)overflow=true;else posts.push({path:new URL(request.url()).pathname,body:request.postDataJSON()});}});page.on('pageerror',error=>{if(errors.length>=16)overflow=true;else errors.push(error.message);});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas').first()).toHaveAttribute('data-interaction-ready','true');
 // The deliberately seeded History panel is closed visibly during setup. Its
 // original owner VIEW/explore command is a real acknowledged setup event;
 // precision actions below still permit no shared event or POST.
 if(surface==='dock height'){
  const history=page.locator('.history-panel');await expect(history).toBeVisible();await history.getByRole('button',{name:'Close history panel',exact:true}).click();await expect(history).toBeHidden();
  await expect.poll(async()=>(await json(await request.get(`/api/workspaces/${work.id}`))).events.length).toBe(work.events.length+1);
  const closed=await json(await request.get(`/api/workspaces/${work.id}`));expect(closed.events.slice(work.events.length).map(({type,payload})=>({type,payload}))).toEqual([{type:'view',payload:{panel:'explore'}}]);expect(closed.state.sequence).toBe(work.state.sequence);expect(posts.map(({path,body})=>({path,type:body?.type,payload:body?.payload}))).toEqual([{path:`/api/workspaces/${work.id}/events`,type:'view',payload:{panel:'explore'}}]);posts.length=0;
 }
 const baseline=await json(await request.get(`/api/workspaces/${work.id}`));
 if(surface==='dock height'){
  await invokeWorkspaceCommand(page,'Open conventional sequence browser');const dock=page.locator('.studio-bottom-dock');await expect(dock).toBeVisible();const slider=dock.getByRole('slider',{name:'Conventional browser height',exact:true}),current=dock.locator('output[aria-label="Current conventional browser height"]');await expect(slider).toHaveValue('28');await expect(current).toHaveText('28%');
  const field=await openPrecision(dock,'Conventional browser height percent');await draftKeys(field,'28','35',async()=>{await expect(slider).toHaveValue('28');await expect(current).toHaveText('28%');});await expect(slider).toHaveValue('35');await expect(current).toHaveText('35%');await expect(field).toHaveValue('35');
  await slider.focus();await slider.press('Home');await expect(slider).toHaveValue('20');await expect(current).toHaveText('20%');await expect(field).toHaveValue('20');
 }else if(surface==='History comparison operand'){
  await invokeWorkspaceCommand(page,'History & replay');const history=page.locator('.history-panel');await expect(history).toBeVisible();const field=history.getByRole('textbox',{name:'Diff base revision',exact:true}),original=await field.inputValue(),comparison=history.getByRole('status').filter({hasText:/Comparing .* against revision/});await expect(history.getByRole('button',{name:'Restore this version',exact:true})).toBeDisabled();
  for(const raw of ['','-','99','1.5']){await field.fill(raw);await field.press('Enter');await expect(field).toHaveValue(raw);await expect(field).toHaveAttribute('aria-invalid','true');await expect(comparison).toContainText('against revision '+original+'.');await field.press('Escape');await expect(field).toHaveValue(original);}
  await field.fill('2');await expect(comparison).toContainText('against revision 2.');await expect(field).toHaveValue('2');await field.fill('');await field.press('Escape');await expect(field).toHaveValue('2');await expect(history.getByRole('button',{name:'Restore this version',exact:true})).toBeDisabled();
 }else if(surface==='History panel revision'||surface==='Historical playback revision'){
  await invokeWorkspaceCommand(page,'History & replay');const history=page.locator('.history-panel');await expect(history).toBeVisible();await expect(history.getByRole('button',{name:'Restore this version',exact:true})).toBeDisabled();let target=history,original=String(work.revision),next='2';
  if(surface==='Historical playback revision'){await history.getByRole('slider',{name:'History revision',exact:true}).fill('2');target=page.getByRole('region',{name:'Historical playback',exact:true});await expect(target).toBeVisible();original='2';next='1';await expect(target.getByRole('button',{name:'Restore this version',exact:true})).toBeDisabled();}
  const slider=target.getByRole('slider',{name:'History revision',exact:true}),field=await openPrecision(target,'History revision precision');await draftKeys(field,original,next,async()=>{await expect(slider).toHaveValue(original);});await expect(slider).toHaveValue(next);await expect(page.getByRole('region',{name:'Historical playback',exact:true})).toContainText(`Revision ${next} of ${work.revision}`);await expect(field).toHaveValue(next);
  await slider.fill(String(work.revision));await expect(field).toHaveValue(String(work.revision));await expect(target.getByRole('button',{name:'Restore this version',exact:true})).toBeDisabled();
 }else{
  await invokeWorkspaceCommand(page,'Adaptive nanopore sampling');const panel=page.locator('section.optimization').filter({has:page.locator('#research-input')}),editor=panel.locator('#research-input'),privateRaw='{ "retained":"viewer local", "unfinished":';await expect(editor).toBeEditable();await editor.fill(privateRaw);await panel.locator('.saved-analyses > button').filter({hasText:'Adaptive nanopore sampling'}).click();await expect(panel.getByRole('region',{name:'Recorded research run inspection',exact:true})).toBeVisible();await expect(editor).toHaveAttribute('readonly','');expect(JSON.parse(await editor.inputValue())).toEqual(recorded.input);await expect(panel.getByRole('button',{name:'Run research model',exact:true})).toBeDisabled();
  const download=async()=>{const pending=page.waitForEvent('download');await panel.getByRole('button',{name:'Export research result',exact:true}).click();return JSON.parse(await readFile(await(await pending).path(),'utf8'));},before=await download();expect(before).toEqual({manifest:recorded.manifest,input:recorded.input,result:recorded.result});expect(before.manifest.source).toBeNull();
  const timeline=panel.getByRole('region',{name:'Synthetic nanopore timeline',exact:true}),slider=timeline.getByRole('slider',{name:'Simulation read timeline',exact:true}),field=await openPrecision(timeline,'Simulation read number');await draftKeys(field,'1','3',async()=>{await expect(slider).toHaveValue('0');});await expect(slider).toHaveValue('2');await expect(timeline).toContainText('Read timeline');await expect(timeline).toContainText('3/3');await expect(timeline).toContainText('Time 2.0000 s');await expect(field).toHaveValue('3');await slider.fill('1');await expect(field).toHaveValue('2');expect(await download()).toEqual(before);
  await panel.getByRole('button',{name:'Return to current draft',exact:true}).click();await expect(editor).toBeEditable();await expect(editor).toHaveValue(privateRaw);
 }
 const final=await json(await request.get(`/api/workspaces/${work.id}`));expect(final.events).toEqual(baseline.events);for(const key of ['sequence','reference','sequenceRevision','tracks','annotations','researchRuns'])expect(final.state[key]).toEqual(baseline.state[key]);expect(posts).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);const policies=await json(await request.get(`/api/workspaces/${work.id}/computation-policies`));expect(policies.runs).toEqual([]);
 await testInfo.attach('slider-precision-real-server-receipt',{body:JSON.stringify({layout,surface,role:readonly?'viewer':'owner',scientificJobs:0,providerJobs:0,eventsUnchanged:true,originalArtifactsUnchanged:true,posts,errors,overflow}),contentType:'application/json'});
});
