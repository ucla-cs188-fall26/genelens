import {test,expect} from '@playwright/test';
import {replay} from '../shared/model.js';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';
import {inspectSequencePoint} from './helpers/visible-sequence-contact.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};

// Real guest/owner, original server authorization, source validation, local Motif
// solver and persistence. Only the original outgoing request is transport-held:
// it was submitted from live UI, then reaches the real server after workspace
// replay is selected. No solver/auth/role/ledger/response is substituted. This
// does not claim a server job was already running before the transport release.
for(const layout of ['studio','immersive'])test(`${layout}: workspace historical snapshot and exact edit inspection survive original authorized Motif completion`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED history completion overlap'}}));
 expect(work.owner).toBe(user.id);
 const read=()=>page.request.get(`/api/workspaces/${work.id}`).then(json);
 async function seed(type,payload){work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;return work.events.at(-1);}
 const sequence='C'.repeat(96);
 await seed('load',{genome:'custom',chrom:'SIMULATED-history-completion',start:0,sequence,source:'SIMULATED input; real original local Motif execution',tracks:[]});
 await seed('view',{panel:'history',center:48,span:72,sceneLevel:'sequence',camera:null,dockOpen:false});
 const targetRevision=work.revision,target=replay(work.initial,work.events,targetRevision);
 const edit=await seed('edit',{start:0,end:4,sequence:'AAAA'}),head=structuredClone(work.state);
 expect(target.sequence).toBe(sequence);expect(head.sequence).toBe('AAAA'+'C'.repeat(92));expect(head.sequence).not.toBe(target.sequence);
 await page.addInitScript(({actor,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));
  localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));
 },{actor:user.id,id:work.id,layout});
 const errors=[],scientific=[],analysisPosts=[];let overflow=false,captured=null,forwardedAt=null,historyEnteredAt=null,completed=null,final=null;
 const keep=(rows,value)=>{if(rows.length<32)rows.push(value);else overflow=true;};
 page.on('pageerror',error=>keep(errors,error.message));
 page.on('request',request=>{if(request.method()!=='POST')return;const path=new URL(request.url()).pathname;if(/^\/api\/(?:optimize|research|train|generate)(?:\/|$)/.test(path))keep(scientific,path);if(path===`/api/workspaces/${work.id}/events`&&request.postDataJSON()?.type==='analysis')keep(analysisPosts,request.postDataJSON());});
 let release;const gate=new Promise(resolve=>release=resolve);
 await page.route('**/api/optimize/motif',async route=>{
  expect(route.request().method()).toBe('POST');expect(captured).toBeNull();captured=route.request().postDataJSON();await gate;forwardedAt=Date.now();await route.continue();
 });
 try{
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expectWorkspaceSaved(page,layout);
  const originalCanvas=await canvas.elementHandle();await invokeWorkspaceCommand(page,'Motif detection');const panel=page.locator('.tool-drawer');await expect(panel).toBeVisible();
  await panel.getByRole('button',{name:'Use open sequence',exact:true}).click();const editor=panel.locator('#solver-input');await expect.poll(async()=>JSON.parse(await editor.inputValue()).sequence).toBe(head.sequence);
  await panel.getByRole('textbox',{name:'IUPAC motif pattern',exact:true}).fill('CC');await panel.getByRole('button',{name:'Update iupac motif pattern',exact:true}).click();await expect.poll(async()=>JSON.parse(await editor.inputValue()).pattern).toBe('CC');
  await expectWorkspaceSaved(page,layout);
  const beforeRun=await read(),run=panel.getByRole('button',{name:'Run optimization',exact:true});await expect(run).toBeEnabled();
  const responsePending=page.waitForResponse(response=>response.request().method()==='POST'&&new URL(response.url()).pathname==='/api/optimize/motif');responsePending.catch(()=>{});await run.click();await expect.poll(()=>captured!==null).toBe(true);await expect(panel.locator('button.run-solver')).toBeDisabled();
  expect(captured.computation.trigger).toBe('user');expect(captured.computation.workspaceId).toBe(work.id);expect(captured.computation.requestId).toEqual(expect.any(String));
  expect(captured.computation.invocation.scope).toBe('sequence');expect(captured.computation.invocation.context.sequence).toBe(head.sequence);expect(captured.computation.invocation.workspaceRevision).toBe(beforeRun.revision);expect(captured.computation.invocation.headEventId).toBe(beforeRun.events.at(-1).id);
  expect(forwardedAt).toBeNull();
  await invokeWorkspaceCommand(page,'History & replay');const history=page.locator('.history-panel');await expect(history).toBeVisible();await history.getByRole('slider',{name:'History revision',exact:true}).press('Home');
  const playback=page.getByRole('region',{name:'Historical playback',exact:true}),revision=playback.getByRole('slider',{name:'History revision',exact:true});await expect(playback).toBeVisible();
  for(let index=0;index<targetRevision;index++){await revision.press('ArrowRight');await expect(revision).toHaveValue(String(index+1));}
  await expect(revision).toHaveValue(String(targetRevision));
  // A historical snapshot may hide its recorded panel. This original command
  // reopens History locally without returning to live or posting a VIEW.
  await invokeWorkspaceCommand(page,'History & replay');await expect(history).toBeVisible();await expect(revision).toHaveValue(String(targetRevision));
  await history.getByRole('button',{name:'Inspect recorded DNA edit '+edit.id,exact:true}).click();const inspection=history.getByRole('region',{name:'Recorded DNA edit comparison',exact:true});await expect(inspection).toBeVisible();
  await expect(inspection).toContainText('Recorded event '+edit.id);await expect(inspection.locator('pre').nth(0)).toContainText('[CCCC]');await expect(inspection.locator('pre').nth(1)).toContainText('[AAAA]');
  const inspectedText=await inspection.innerText(),pose=await inspectSequencePoint(canvas,[0,0,0]);expect(pose).toBeTruthy();historyEnteredAt=Date.now();
  expect(forwardedAt).toBeNull();expect((await read()).state.sequence).toBe(head.sequence);expect(analysisPosts).toEqual([]);await expect(page.getByRole('dialog',{name:'Original run snapshot',exact:true})).toHaveCount(0);
  const jobId=captured.computation.requestId,analysisAck=page.waitForResponse(response=>{const request=response.request();return request.method()==='POST'&&new URL(request.url()).pathname===`/api/workspaces/${work.id}/events`&&request.postDataJSON()?.type==='analysis'&&request.postDataJSON()?.payload?.manifest?.id===jobId;});analysisAck.catch(()=>{});
  release();const response=await responsePending;expect(response.ok(),await response.text()).toBeTruthy();await response.finished();const result=await response.json();expect(result.hits.length).toBeGreaterThan(0);
  await expect.poll(async()=>{const ledger=await json(await page.request.get(`/api/workspaces/${work.id}/computation-policies`));return ledger.runs.find(row=>row.id===jobId)?.status;}).toBe('completed');
  completed=await json(await page.request.get(`/api/workspaces/${work.id}/computation-runs/${jobId}`));expect(completed.id).toBe(jobId);expect(completed.workspaceId).toBe(work.id);expect(completed.userId).toBe(user.id);expect(completed.action).toBe('optimization');expect(completed.provider).toBe('local-optimizer');expect(completed.trigger).toBe('user');expect(completed.policyId).toBeNull();
  const {computation,...input}=captured;expect(completed.input).toEqual({kind:'motif',input});expect(completed.output).toEqual(result);expect(completed.invocation.context.sequence).toBe(head.sequence);expect(completed.invocation.verification).toBe('authoritative-workspace-history');
  const recordedAck=await analysisAck;expect(recordedAck.ok(),await recordedAck.text()).toBeTruthy();await recordedAck.finished();
  await expect.poll(async()=>(await read()).events.filter(event=>event.type==='analysis'&&event.payload.manifest.id===jobId).length).toBe(1);final=await read();
  const recorded=final.events.find(event=>event.type==='analysis'&&event.payload.manifest.id===jobId);expect(recorded.userId).toBe(user.id);expect(recorded.payload.input).toEqual(input);expect(recorded.payload.result).toEqual(result);expect(recorded.payload.manifest.workspaceId).toBe(work.id);expect(analysisPosts).toHaveLength(1);
  for(const field of ['sequence','reference','sequenceRevision','annotations','tracks'])expect(final.state[field]).toEqual(head[field]);expect(replay(final.initial,final.events,targetRevision)).toEqual(target);
  // Require actual Main acknowledgement commit, not merely a server GET that
  // could precede later client presentation changes.
  await expect(revision).toHaveAttribute('max',String(final.revision));await expect(history.getByRole('slider',{name:'History revision',exact:true})).toHaveAttribute('max',String(final.revision));
  expect(forwardedAt).toBeGreaterThanOrEqual(historyEnteredAt);await expect(playback).toBeVisible();await expect(revision).toHaveValue(String(targetRevision));await expect(history).toBeVisible();await expect(inspection).toBeVisible();expect(await inspection.innerText()).toBe(inspectedText);
  expect(await canvas.evaluate((node,old)=>node===old&&node.isConnected,originalCanvas)).toBe(true);const after=await inspectSequencePoint(canvas,[0,0,0]);for(const key of ['position','quaternion','target'])expect(after[key]).toEqual(pose[key]);await expect(page.getByRole('dialog',{name:'Original run snapshot',exact:true})).toHaveCount(0);
  expect(scientific).toEqual(['/api/optimize/motif']);expect(errors).toEqual([]);expect(overflow).toBe(false);
  await testInfo.attach('historical-workspace-after-original-job',{body:await page.screenshot({path:testInfo.outputPath('historical-workspace-after-original-job.png')}),contentType:'image/png'});
 }finally{
  release();await testInfo.attach('historical-job-completion-receipt',{body:JSON.stringify({layout,userId:user.id,workspaceId:work.id,targetRevision,targetSequence:target.sequence,headSequence:head.sequence,submitted:captured,historyEnteredAt,forwardedAt,completed,finalRevision:final?.revision??null,scientific,analysisPosts,errors,overflow,qualification:'SIMULATED short DNA with genuine original local Motif solver, user authorization/source verification/job ID/server persistence. Transport-held live submission reaches original server only after actual workspace historical revision+exact edit inspection are selected. Not a claim of server-running-before-replay, external biological efficacy, device or performance acceptance.'}),contentType:'application/json'});
 }
});
