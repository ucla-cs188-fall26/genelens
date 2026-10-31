import {measureFooterControl} from './helpers/footer-control-readability.js';
import {measureRecoveryFooterButton} from './helpers/recovery-footer-readability.js';
import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {inputHash} from '../shared/analysis-run.js';
import {examples} from '../shared/examples.js';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
// Supplied synthetic sample calls are optimization scenarios, not measured linkage.
for(const layout of ['studio','immersive'])test(layout+': explicit linkage choice changes genuine panel optimum and removal restores it',async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED explicit linkage '+layout}}));
 work=(await json(await page.request.post('/api/workspaces/'+work.id+'/events',{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'SIMULATED-panel',start:100,sequence:'AACCGGTTAACC',source:'SIMULATED',tracks:[]}}}))).workspace;
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));},{actor:user.id,id:work.id,layout});
 const submissions=[],errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.method()==='POST'&&new URL(r.url()).pathname.startsWith('/api/optimize/'))submissions.push({path:new URL(r.url()).pathname,body:r.postDataJSON()});});
 const read=()=>page.request.get('/api/workspaces/'+work.id).then(json);await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');const originalCanvas=await canvas.elementHandle();
 try{
  await invokeWorkspaceCommand(page,'Variant panel selection');const panel=page.locator('section.optimization').filter({has:page.locator('#solver-input')}),editor=panel.locator('#solver-input');
  const input={...structuredClone(examples['variant-panel']),provenance:{scope:'SIMULATED supplied sample calls; no inferred linkage or biological efficacy',unknown:[17,false]}};
  await panel.locator('.inline-actions input[type=file]').setInputFiles({name:'simulated-linkage.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(input))});await expect.poll(async()=>JSON.parse(await editor.inputValue())).toEqual(input);await expectWorkspaceSaved(page,layout);
  const before=await read(),first=panel.getByRole('combobox',{name:'First linkage marker',exact:true}),second=panel.getByRole('combobox',{name:'Second linkage marker',exact:true}),cost=panel.getByRole('textbox',{name:'Marker selection cost',exact:true});
  await expect(first).toHaveValue('');await expect(second).toHaveValue('');await expect(panel.getByRole('button',{name:'Add linkage conflict',exact:true})).toBeDisabled();expect(submissions).toEqual([]);
  const receipts=[];
  async function run(expected,ids,phase){
   const originalInput=structuredClone(input),oldCount=submissions.length,response=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/api/optimize/variant-panel');
   await panel.getByRole('button',{name:'Run optimization',exact:true}).click();const result=await json(await response);expect(result.solver).toBe('HiGHS LP / MILP');expect(result.status).toBe('Optimal');expect(result.feasible).toBe(true);expect(result.optimal).toBe(true);expect(result.objective).toBe(expected);expect(result.selected.map(s=>s.id).sort()).toEqual([...ids].sort());
   // Independent supplied-call feasibility and declared pair check.
   for(let a=0;a<input.samples.length;a++)for(let b=a+1;b<input.samples.length;b++)expect(result.selected.some(s=>s.genotypes[input.samples[a]]!==s.genotypes[input.samples[b]])).toBe(true);
   for(const [a,b] of input.linkageConflicts)expect(result.selected.filter(s=>s.id===a||s.id===b).length).toBeLessThanOrEqual(1);
   expect(submissions).toHaveLength(oldCount+1);const {computation,...submitted}=submissions.at(-1).body;expect(submitted).toEqual(originalInput);expect(computation.workspaceId).toBe(work.id);
   await panel.locator('.result-metric').scrollIntoViewIfNeeded();await expect(panel.locator('.result-metric strong')).toHaveText(expected.toFixed(4));await testInfo.attach(phase,{body:await page.screenshot({path:testInfo.outputPath(phase+'.png')}),contentType:'image/png'});
   // Export remains bound to the completed run after a distinct unsubmitted draft.
   await editor.fill(JSON.stringify({...input,unsubmittedNextDraft:phase}));const downloading=page.waitForEvent('download');await panel.getByRole('button',{name:'Export solution',exact:true}).click();const artifact=JSON.parse(await readFile(await(await downloading).path(),'utf8'));expect(artifact.kind).toBe('variant-panel');expect(artifact.input).toEqual(originalInput);expect(artifact.result).toEqual(result);expect(artifact.manifest.id).toBe(computation.requestId);expect(artifact.manifest.inputs).toEqual(originalInput);expect(artifact.manifest.inputHash).toBe(await inputHash(originalInput));expect(artifact.manifest.scope).toBe('scenario');expect(artifact.manifest.source).toBeNull();
   await expect.poll(async()=>(await read()).events.filter(e=>e.type==='analysis'&&e.payload.manifest?.id===computation.requestId).length).toBe(1);const ledger=await json(await page.request.get('/api/workspaces/'+work.id+'/computation-runs/'+computation.requestId));expect(ledger.status).toBe('completed');expect(ledger.userId).toBe(user.id);expect(ledger.input).toEqual({kind:'variant-panel',input:originalInput});expect(ledger.inputHash).toBe(await inputHash({kind:'variant-panel',input:originalInput}));expect(ledger.output).toEqual(result);
   receipts.push({phase,objective:result.objective,selected:result.selected.map(s=>s.id),job:computation.requestId,input:originalInput});await editor.fill(JSON.stringify(input));
  }
  const beforeFirst=await read();expect(beforeFirst.state).toEqual(before.state);expect(beforeFirst.events).toEqual(before.events);expect(beforeFirst.revision).toBe(before.revision);expect(submissions).toHaveLength(0);
  await run(2,['rs1','rs2'],'baseline-optimum');
  await cost.fill('-');await first.selectOption('1');await second.selectOption('2');await panel.getByRole('button',{name:'Add linkage conflict',exact:true}).click();input.linkageConflicts=[['rs1','rs2']];await expect.poll(async()=>JSON.parse(await editor.inputValue())).toEqual(input);await expect(cost).toHaveValue('-');expect(submissions).toHaveLength(1);await cost.press('Escape');await expect(cost).toHaveValue('1');
  await run(3,['rs1','rs3'],'explicit-conflict-optimum');
  await cost.fill('-');await panel.getByRole('button',{name:'Remove selected linkage conflict',exact:true}).click();input.linkageConflicts=[];await expect.poll(async()=>JSON.parse(await editor.inputValue())).toEqual(input);await expect(cost).toHaveValue('-');expect(submissions).toHaveLength(2);await cost.press('Escape');await run(2,['rs1','rs2'],'removed-conflict-optimum');
  const final=await read();for(const key of ['sequence','reference','sequenceRevision','annotations','tracks'])expect(final.state[key]).toEqual(work.state[key]);expect(final.events.filter(e=>['edit','annotation','research'].includes(e.type))).toEqual([]);expect(final.events.filter(e=>e.type==='analysis')).toHaveLength(3);expect(submissions).toHaveLength(3);expect(new Set(receipts.map(r=>r.job)).size).toBe(3);expect(errors).toEqual([]);expect(await canvas.evaluate((n,old)=>n===old&&n.isConnected,originalCanvas)).toBe(true);
  await testInfo.attach('actual-linkage-consequences',{body:JSON.stringify({layout,declaredSynthetic:true,receipts,solverJobs:submissions.length,sameCanvas:true,errors,scope:'Three deliberate Run actions, exactly one real job/owned ledger each. Live-result exports after unsubmitted draft, not Saved navigation or biological linkage inference.'}),contentType:'application/json'});

  // LAST presentation-only footer gate, after all original three-run/source/export gates.
  const beforeFooter=await read(),recovery=page.locator('.studio-statusbar').getByRole('button',{name:'Retained recovery data',exact:true});await expect(recovery).toBeVisible();
  const footerPaint=await measureRecoveryFooterButton(recovery);await testInfo.attach('retained-recovery-footer',{body:JSON.stringify({layout,...footerPaint}),contentType:'application/json'});await testInfo.attach('retained-recovery-footer',{body:await page.screenshot({path:testInfo.outputPath('retained-recovery-footer.png')}),contentType:'image/png'});
  const afterFooter=await read();expect(afterFooter.state).toEqual(beforeFooter.state);expect(afterFooter.events).toEqual(beforeFooter.events);expect(afterFooter.revision).toBe(beforeFooter.revision);expect(submissions).toHaveLength(3);expect(errors).toEqual([]);expect(await canvas.evaluate((n,old)=>n===old&&n.isConnected,originalCanvas)).toBe(true);
  expect(footerPaint.capped).toBe(false);expect(footerPaint.glyphCount).toBe(Array.from(footerPaint.text).filter(c=>c.trim()).length);expect(footerPaint.clipped,'Original retained recovery label must remain inside the viewport').toEqual([]);expect(footerPaint.fullRectInsideViewport).toBe(true);expect(footerPaint.enabled).toBe(true);expect(footerPaint.nativeHit).toBe(true);

  // LAST named sync-control geometry only; NEVER invoke Pause in this diagnostic.
  const beforeSyncPaint=await read(),pause=page.locator('.studio-statusbar').getByRole('button',{name:'Pause syncing',exact:true});await expect(pause).toBeVisible();
  const syncPaint=await measureFooterControl(pause);await testInfo.attach('pause-syncing-footer',{body:JSON.stringify({layout,...syncPaint}),contentType:'application/json'});await testInfo.attach('pause-syncing-footer',{body:await page.screenshot({path:testInfo.outputPath('pause-syncing-footer.png')}),contentType:'image/png'});
  const afterSyncPaint=await read();expect(afterSyncPaint.state).toEqual(beforeSyncPaint.state);expect(afterSyncPaint.events).toEqual(beforeSyncPaint.events);expect(afterSyncPaint.revision).toBe(beforeSyncPaint.revision);expect(submissions).toHaveLength(3);expect(errors).toEqual([]);expect(await canvas.evaluate((n,old)=>n===old&&n.isConnected,originalCanvas)).toBe(true);
  expect(syncPaint.capped).toBe(false);expect(syncPaint.glyphCount).toBe(Array.from(syncPaint.text).filter(c=>c.trim()).length);expect(syncPaint.clipped,'Original Pause syncing label must remain inside the viewport').toEqual([]);expect(syncPaint.fullRectInsideViewport).toBe(true);expect(syncPaint.enabled).toBe(true);expect(syncPaint.nativeHit).toBe(true);
 }finally{await originalCanvas.dispose();}
});
