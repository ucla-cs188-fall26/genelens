import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
for(const layout of ['studio','immersive'])test(`${layout}: recorded tissue probabilities preserve unknown values without quantitative claims`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED recorded tissue values'}}));
 const post=async(type,payload)=>{work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;};
 await post('load',{genome:'custom',chrom:'SIMULATED-tissue-values',start:0,sequence:'AACCGGTT',source:'SIMULATED',tracks:[]});
 const input={original:'SIMULATED recorded input'},result={status:'Recorded original tissue values',per_gene:{'Missing original':null,'String original':'0.5','Negative original':-.1,'Above one original':1.1,'Boolean original':false,'Object original':{recorded:.5},'Valid zero':0,'Valid half':.5,'Valid one':1},unknown:{retained:[17,false]}},manifest={id:'original-tissue-values',module:'tissue',status:'completed',inputs:input,valueKind:'simulated'};
 await post('research',{kind:'tissue',input,result,manifest});
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{actor:user.id,id:work.id,layout});
 const errors=[],jobs=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{const path=new URL(request.url()).pathname;if(request.method()==='POST'&&/^\/api\/(?:optimize|research|train|generate)(?:\/|$)/.test(path))jobs.push(path);});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');const original=await canvas.elementHandle();
 try{
  await invokeWorkspaceCommand(page,'Tissue & depth design');await expectWorkspaceSaved(page,layout);const panel=page.locator('section.optimization').filter({has:page.locator('#research-input')}),editor=panel.locator('#research-input'),draft='{ "privateDraft":';await editor.fill(draft);const before=await json(await page.request.get(`/api/workspaces/${work.id}`));
  await panel.locator('.saved-analyses > button').filter({hasText:result.status}).click();await expect(editor).toHaveJSProperty('readOnly',true);await expect(panel.getByRole('button',{name:'Run research model',exact:true})).toBeDisabled();
  for(const [gene,value]of Object.entries(result.per_gene)){
   const row=panel.locator('.ancestry-row').filter({has:page.getByText(gene,{exact:true})});await expect(row).toHaveCount(1);
   if(typeof value==='number'&&value>=0&&value<=1){await expect(row).toContainText((value*100).toFixed(1)+'% detection probability');await expect(row.locator(':scope > div')).toHaveCount(1);expect(await row.locator(':scope > div').evaluate(node=>node.style.width)).toBe(value*100+'%');}
   else{await expect(row).toContainText('Detection probability unavailable');await expect(row.locator(':scope > div')).toHaveCount(0);await expect(row).not.toContainText('% detection probability');}
  }
  await panel.getByText('Missing original',{exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:testInfo.outputPath('recorded-tissue-values.png')});
  const summary=panel.locator('summary').filter({hasText:/^Full run output$/});await summary.click();expect(JSON.parse(await summary.locator('..').locator('pre').textContent())).toEqual(result);
  const downloading=page.waitForEvent('download');await panel.getByRole('button',{name:'Export research result',exact:true}).click();const packet=JSON.parse(await readFile(await(await downloading).path(),'utf8'));expect(packet).toEqual({manifest,input,result});
  await panel.getByRole('button',{name:'Return to current draft',exact:true}).click();await expect(editor).toHaveValue(draft);await expect(editor).toHaveJSProperty('readOnly',false);
  const after=await json(await page.request.get(`/api/workspaces/${work.id}`));expect(after.state).toEqual(before.state);expect(after.events).toEqual(before.events);expect(after.revision).toBe(before.revision);expect(await canvas.evaluate((node,old)=>node===old&&node.isConnected,original)).toBe(true);expect(errors).toEqual([]);expect(jobs).toEqual([]);expect((await json(await page.request.get(`/api/workspaces/${work.id}/computation-policies`))).runs).toEqual([]);
 }finally{await original.dispose();}
});
