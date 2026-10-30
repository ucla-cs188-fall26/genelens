import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
for(const layout of ['studio','immersive'])test(`${layout}: original recorded research charts preserve gaps signed values and exact exports`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED recorded research charts'}}));
 const post=async(type,payload)=>{work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;};
 await post('load',{genome:'custom',chrom:'SIMULATED-chart-records',start:0,sequence:'AACCGGTT'.repeat(15),source:'SIMULATED',tracks:[]});await post('view',{center:60,span:72,sceneLevel:'sequence',camera:null,rotation:0,dockOpen:false,reducedMotion:true});
 const records=[{kind:'tissue',result:{status:'Original unavailable monthly',monthly:'recorded legacy rows'}},{kind:'tissue',result:{status:'Original signed monthly gaps',monthly:[{month:-4,expected_benefit:-2},{month:-3,expected_benefit:-1},null,{month:0,expected_benefit:1},{month:1,expected_benefit:2},{month:'2',expected_benefit:3}]}},{kind:'nanopore',result:{status:'Original posterior gaps',trace:[{time:0,correct_posterior:0},{time:1,correct_posterior:.25},null,{time:3,correct_posterior:.75},{time:4,correct_posterior:1},{time:5,correct_posterior:1.1}]}}].map((record,index)=>{const input={original:'SIMULATED recorded chart '+index};return {...record,input,result:{...record.result,unknown:{retained:[17,false]}},manifest:{id:'original-chart-'+index,module:record.kind,status:'completed',inputs:input,valueKind:'simulated'}};});
 for(const record of records)await post('research',record);
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{actor:user.id,id:work.id,layout});
 const errors=[],jobs=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{const path=new URL(request.url()).pathname;if(request.method()==='POST'&&/^\/api\/(?:optimize|research|train|generate)(?:\/|$)/.test(path))jobs.push(path);});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');const original=await canvas.elementHandle();
 try{
  await invokeWorkspaceCommand(page,'Tissue & depth design');await expectWorkspaceSaved(page,layout);const panel=page.locator('section.optimization').filter({has:page.locator('#research-input')}),editor=panel.locator('#research-input'),draft='{ "privateChartDraft":';await editor.fill(draft);const before=await json(await page.request.get(`/api/workspaces/${work.id}`));
  for(const [index,record]of records.entries()){
   await panel.locator('.saved-analyses > button').filter({hasText:record.result.status}).click();await expect(editor).toHaveJSProperty('readOnly',true);await expect(panel.getByRole('button',{name:'Run research model',exact:true})).toBeDisabled();
   const label=record.kind==='nanopore'?'Posterior probability of the correct SV':'Expected diagnostic benefit by month',status=panel.getByRole('status',{name:label+' data availability',exact:true}),chart=panel.getByRole('img',{name:label,exact:true});
   if(index===0){await expect(status).toContainText('Recorded chart preview unavailable');await expect(chart).toHaveCount(0);}
   else{
    await expect(status).toContainText('4 available points');await expect(status).toContainText('2 unavailable rows');await expect(chart).toBeVisible();await expect(chart.locator('polyline')).toHaveCount(2);
    const coordinates=await chart.locator('polyline').evaluateAll(lines=>lines.map(line=>line.getAttribute('points').split(' ').map(point=>point.split(',').map(Number))));for(const line of coordinates){expect(line).toHaveLength(2);for(const [x,y]of line){expect(Number.isFinite(x)&&x>=35&&x<=445).toBe(true);expect(Number.isFinite(y)&&y>=12&&y<=135).toBe(true);}}
    if(index===1){await expect(chart.locator('text').filter({hasText:/^-4$/})).toBeVisible();await expect(chart.locator('text').filter({hasText:/^-2\.00$/})).toBeVisible();}
   }
   await status.scrollIntoViewIfNeeded();await page.screenshot({path:testInfo.outputPath('recorded-chart-'+index+'.png')});
   const summary=panel.locator('summary').filter({hasText:/^Full run output$/});if(await summary.locator('..').getAttribute('open')===null)await summary.click();expect(JSON.parse(await summary.locator('..').locator('pre').textContent())).toEqual(record.result);
   const downloading=page.waitForEvent('download');await panel.getByRole('button',{name:'Export research result',exact:true}).click();expect(JSON.parse(await readFile(await(await downloading).path(),'utf8'))).toEqual({manifest:record.manifest,input:record.input,result:record.result});
   await panel.getByRole('button',{name:'Return to current draft',exact:true}).click();await expect(editor).toHaveValue(draft);await expect(editor).toHaveJSProperty('readOnly',false);
  }
  const after=await json(await page.request.get(`/api/workspaces/${work.id}`));expect(after.state).toEqual(before.state);expect(after.events).toEqual(before.events);expect(after.revision).toBe(before.revision);expect(await canvas.evaluate((node,old)=>node===old&&node.isConnected,original)).toBe(true);expect(errors).toEqual([]);expect(jobs).toEqual([]);expect((await json(await page.request.get(`/api/workspaces/${work.id}/computation-policies`))).runs).toEqual([]);
 }finally{await original.dispose();}
});
