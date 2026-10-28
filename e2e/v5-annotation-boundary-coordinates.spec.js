import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
for(const layout of ['studio','immersive'])test(`${layout}: saved pin roster explains working boundaries without changing native anchors`,async({page})=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED boundary labels'}}));
 const seed=async(type,payload)=>{work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;};
 await seed('load',{genome:'custom',chrom:'SIMULATED-boundaries',start:1000,sequence:'AACCGG',source:'SIMULATED',tracks:[]});
 for(const start of [0,3,6])await seed('annotation',{kind:'pin',start,end:start,label:'Boundary '+start});
 await seed('view',{center:1003,span:36,sceneLevel:'sequence'});
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout});
 const writes=[],errors=[];page.on('request',request=>{if(request.method()!=='GET')writes.push({path:new URL(request.url()).pathname,method:request.method()});});page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await invokeWorkspaceCommand(page,'Manage annotations');const dialog=page.getByRole('dialog',{name:'Project annotations',exact:true});await expect(dialog).toBeVisible();
 for(const [offset,description]of [[0,'before the first base (base 1)'],[3,'between bases 3 and 4'],[6,'after the last base (base 6)']]){
  const row=dialog.locator('article').filter({has:page.getByRole('button',{name:'Boundary '+offset,exact:true})});await expect(row).toContainText('Project boundary');await expect(row).toContainText(description);
 }
 const saved=await json(await page.request.get(`/api/workspaces/${work.id}`));for(const field of ['sequence','reference','sequenceRevision','annotations','tracks','view'])expect(saved.state[field]).toEqual(work.state[field]);expect(saved.events).toEqual(work.events);expect(writes).toEqual([]);expect(errors).toEqual([]);
});
