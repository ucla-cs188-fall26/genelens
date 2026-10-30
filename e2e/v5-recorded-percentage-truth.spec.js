import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};

// Recorded diagnostic values are deliberately not a scientific computation.
for(const layout of ['studio','immersive'])for(const kind of ['population-crispr','ancestry'])test(`${layout}: recorded ${kind} preserves unavailable fractions and original export`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED original diagnostic fractions'}}));
 const post=async(type,payload)=>{work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;};
 await post('load',{genome:'custom',chrom:'SIMULATED-recorded-fractions',start:0,sequence:'AACCGGTT',source:'SIMULATED',tracks:[]});
 const input={original:'SIMULATED imported diagnostic record'},result=kind==='ancestry'?{status:'Recorded diagnostic',scores:[{population:'Missing',relativeLikelihood:null},{population:'Text',relativeLikelihood:'0.5'},{population:'Valid zero',relativeLikelihood:0},{population:'Valid half',relativeLikelihood:.5}],assumptions:'Relative likelihoods, not ancestry percentages.',unknown:{retained:[17,false]}}:{status:'Recorded diagnostic',populationCoverage:0,requiredPopulationCoverage:null,unknown:{retained:[17,false]}},manifest={id:'original-fractions',module:kind,status:'completed',inputs:input,valueKind:'simulated'};
 await post('analysis',{kind,input,result,manifest});
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{actor:user.id,id:work.id,layout});
 const jobs=[],errors=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/^\/api\/(?:optimize|research|train|generate)(?:\/|$)/.test(new URL(request.url()).pathname))jobs.push(request.url());});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');const originalCanvas=await canvas.elementHandle();
 try{
  await invokeWorkspaceCommand(page,kind==='ancestry'?'Ancestry estimation':'Population-aware CRISPR');await expectWorkspaceSaved(page,layout);
  const panel=page.locator('section.optimization').filter({has:page.locator('#solver-input')}),editor=panel.locator('#solver-input'),raw='{ "privateNextDraft":';await editor.fill(raw);const before=await json(await page.request.get(`/api/workspaces/${work.id}`));
  await panel.locator('.saved-analyses > button').first().click();await expect(editor).toHaveJSProperty('readOnly',true);await expect(panel.getByRole('button',{name:'Run optimization',exact:true})).toBeDisabled();
  if(kind==='ancestry'){
   for(const name of ['Missing','Text']){const row=panel.locator('.ancestry-row').filter({has:page.getByText(name,{exact:true})});await expect(row).toContainText('Unavailable');await expect(row.locator('div')).toHaveCount(0);}
   await expect(panel.locator('.ancestry-row').filter({hasText:'Valid zero'})).toContainText('0.0% relative likelihood');await expect(panel.locator('.ancestry-row').filter({hasText:'Valid half'})).toContainText('50.0% relative likelihood');
  }else{await expect(panel.locator('.result-metric > span')).toContainText('REQUIRED Unavailable');await expect(panel.locator('.result-metric strong')).toHaveText('0.0%');}
  await (kind==='ancestry'?panel.locator('.ancestry-row').last():panel.locator('.result-metric')).scrollIntoViewIfNeeded();await page.screenshot({path:testInfo.outputPath('actual-recorded-fractions.png')});
  const downloading=page.waitForEvent('download');await panel.getByRole('button',{name:'Export solution',exact:true}).click();const packet=JSON.parse(await readFile(await(await downloading).path(),'utf8'));expect(packet.result).toEqual(result);expect(packet.input).toEqual(input);expect(packet.manifest).toEqual(manifest);
  await panel.getByRole('button',{name:'Return to current draft',exact:true}).click();await expect(editor).toHaveValue(raw);await expect(editor).toHaveJSProperty('readOnly',false);
  const after=await json(await page.request.get(`/api/workspaces/${work.id}`));expect(after.state).toEqual(before.state);expect(after.events).toEqual(before.events);expect(after.revision).toBe(before.revision);expect(jobs).toEqual([]);expect(errors).toEqual([]);expect((await json(await page.request.get(`/api/workspaces/${work.id}/computation-policies`))).runs).toEqual([]);expect(await canvas.evaluate((node,original)=>node===original&&node.isConnected,originalCanvas)).toBe(true);
 }finally{await originalCanvas.dispose();}
});
