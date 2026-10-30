import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
for(const layout of ['studio','immersive'])test(`${layout}: unsupported original likelihood shapes retain inspection export and draft`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED recorded likelihood formats'}}));
 const post=async(type,payload)=>{work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;};
 await post('load',{genome:'custom',chrom:'SIMULATED-likelihood-formats',start:0,sequence:'AACCGGTT',source:'SIMULATED',tracks:[]});
 const records=['Legacy diagnostic text',{originalRows:2},[null],[{population:{recorded:'group'},relativeLikelihood:.5}],[{population:'Valid reference',relativeLikelihood:.5}]].map((scores,index)=>({kind:'ancestry',input:{original:'SIMULATED diagnostic'},result:{status:'Recorded format '+index,scores,unknown:{retained:[17,false]}},manifest:{id:'original-format-'+index,module:'ancestry',status:'completed',inputs:{original:'SIMULATED diagnostic'}}}));
 for(const record of records)await post('analysis',record);
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{actor:user.id,id:work.id,layout});
 const errors=[],jobs=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/^\/api\/(?:optimize|research|train|generate)(?:\/|$)/.test(new URL(request.url()).pathname))jobs.push(request.url());});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');const original=await canvas.elementHandle();
 try{
  await invokeWorkspaceCommand(page,'Ancestry estimation');await expectWorkspaceSaved(page,layout);const panel=page.locator('section.optimization').filter({has:page.locator('#solver-input')}),editor=panel.locator('#solver-input'),raw='{ "privateDraft":';await editor.fill(raw);const before=await json(await page.request.get(`/api/workspaces/${work.id}`));
  for(const [index,record] of records.entries()){
   await panel.locator('.saved-analyses > button').filter({hasText:record.result.status}).click();await expect(editor).toHaveJSProperty('readOnly',true);await expect(panel.getByRole('button',{name:'Run optimization',exact:true})).toBeDisabled();
   const unavailable=panel.getByText('Recorded relative-likelihood preview unavailable. Inspect the full result or export the original record.',{exact:true});
   if(index<4){await expect(unavailable).toBeVisible();await expect(panel.locator('.ancestry-row')).toHaveCount(0);}else{await expect(unavailable).toHaveCount(0);await expect(panel.locator('.ancestry-row')).toContainText('50.0% relative likelihood');}
   const summary=panel.locator('summary').filter({hasText:/^Full result and solver model$/});await summary.click();expect(JSON.parse(await summary.locator('..').locator('pre').textContent())).toEqual(record.result);
   const downloading=page.waitForEvent('download');await panel.getByRole('button',{name:'Export solution',exact:true}).click();const packet=JSON.parse(await readFile(await(await downloading).path(),'utf8'));expect(packet.result).toEqual(record.result);expect(packet.input).toEqual(record.input);expect(packet.manifest).toEqual(record.manifest);
   await page.screenshot({path:testInfo.outputPath('recorded-format-'+index+'.png')});await panel.getByRole('button',{name:'Return to current draft',exact:true}).click();await expect(editor).toHaveValue(raw);await expect(editor).toHaveJSProperty('readOnly',false);
  }
  const after=await json(await page.request.get(`/api/workspaces/${work.id}`));expect(after.state).toEqual(before.state);expect(after.events).toEqual(before.events);expect(after.revision).toBe(before.revision);expect(await canvas.evaluate((node,old)=>node===old&&node.isConnected,original)).toBe(true);expect(jobs).toEqual([]);expect(errors).toEqual([]);expect((await json(await page.request.get(`/api/workspaces/${work.id}/computation-policies`))).runs).toEqual([]);
 }finally{await original.dispose();}
});
