import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
async function setup(page,layout){
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED retained annotation copy'}}));
 const event=async(type,payload)=>{work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;return work;};
 await event('load',{genome:'custom',chrom:'SIMULATED-retained-A',start:1000,sequence:'AACCGGTT',source:'SIMULATED',tracks:[]});
 await event('edit',{start:2,end:3,sequence:'TT'});await event('annotation',{start:1,end:5,label:'SIMULATED retained edited annotation',color:'#ffcc00'});
 await event('load',{genome:'custom',chrom:'SIMULATED-working-B',start:2000,sequence:'GGGGAAAA',source:'SIMULATED',tracks:[]});
 const saved=structuredClone(work.state.annotationLibrary[0]);expect(saved.sequence).toBe('AATTCGGTT');expect(saved.reference).toBe('AACCGGTT');expect(saved.annotations).toHaveLength(1);
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout});
 return {get work(){return work;},saved,event,read:()=>page.request.get(`/api/workspaces/${work.id}`).then(json)};
}
async function disclosure(page,layout){
 await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 const inspector=page.locator('.inspector.open');if(!await inspector.isVisible())await invokeWorkspaceCommand(page,'Properties panel');await expect(inspector).toBeVisible();
 const summary=inspector.locator('summary').filter({hasText:/^Saved annotation regions \(/});await expect(summary).toBeVisible();const details=summary.locator('..');if(!await details.evaluate(node=>node.open))await summary.click();return details;
}
function expectRetained(copy,saved,sourceId){
 expect(copy.id).not.toBe(sourceId);expect(copy.state.source).toMatch(/original source.*not recorded/i);
 for(const key of ['genome','chrom','start','sequence','reference','sequenceRevision','annotations'])expect(copy.state[key]).toEqual(saved[key]);
 expect(copy.events).toEqual([]);
}
for(const layout of ['studio','immersive'])test(`${layout}: explicit Inspector copy preserves exact retained edited DNA and annotations`,async({page},testInfo)=>{
 const f=await setup(page,layout),before=await f.read(),errors=[];page.on('pageerror',error=>{if(errors.length<16)errors.push(error.message);});
 await page.goto('/');const details=await disclosure(page,layout);await expect(details).toContainText('Original source provenance was not recorded.');await details.getByRole('button',{name:'Inspect retained region',exact:true}).click();
 await expect(details.getByRole('button',{name:'Frame matching working DNA',exact:true})).toBeDisabled();await expect(details.getByRole('button',{name:'Create editable copy',exact:true})).toBeEnabled();
 const response=page.waitForResponse(value=>value.request().method()==='POST'&&new URL(value.url()).pathname===`/api/workspaces/${f.work.id}/copy`);await details.getByRole('button',{name:'Create editable copy',exact:true}).click();const copy=await json(await response);expectRetained(copy,f.saved,f.work.id);
 const committed=await json(await page.request.get(`/api/workspaces/${copy.id}`));expectRetained(committed,f.saved,f.work.id);expect(committed.owner).toBe(before.owner);
 await invokeWorkspaceCommand(page,'Open workspace controls');await expect(page.getByRole('combobox',{name:'Select workspace',exact:true})).toHaveValue(copy.id);
 const original=await f.read();for(const key of ['sequence','reference','sequenceRevision','annotations','annotationLibrary'])expect(original.state[key]).toEqual(before.state[key]);expect(errors).toEqual([]);
 await testInfo.attach('retained-region-copy-identities',{body:JSON.stringify({layout,sourceId:f.work.id,destinationId:copy.id,sourceRevision:before.revision,retainedRevision:f.saved.sequenceRevision.id}),contentType:'application/json'});
});
for(const layout of ['studio','immersive'])test(`${layout}: lost copy reply reload recovers the same original after its saved row is removed`,async({page},testInfo)=>{
 const f=await setup(page,layout),path=`/api/workspaces/${f.work.id}/copy`,pattern='**'+path,requests=[],errors=[],receipt={serverCommitted:false,replyAborted:false,overflow:false};let destination;
 page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname===path){if(requests.length>=8||(request.postData()||'').length>4096){receipt.overflow=true;return;}requests.push(request.postDataJSON());}});
 page.on('pageerror',error=>{if(errors.length<16)errors.push(error.message);else receipt.overflow=true;});
 await page.routeWebSocket('**/*',socket=>socket.onMessage(()=>{}));
 await page.route(pattern,async route=>{destination=await json(await route.fetch());receipt.serverCommitted=true;await route.abort('failed');receipt.replyAborted=true;});
 try{
  await page.goto('/');const details=await disclosure(page,layout);await details.getByRole('button',{name:'Inspect retained region',exact:true}).click();await details.getByRole('button',{name:'Create editable copy',exact:true}).click();
  await expect.poll(()=>receipt.serverCommitted&&receipt.replyAborted).toBe(true);await expect(details.getByRole('button',{name:'Recover original copy request',exact:true})).toBeVisible();expect(requests).toHaveLength(1);expectRetained(destination,f.saved,f.work.id);
  // Real canonical restore removes the library row. Recovery must identify its
  // retained original independently; it cannot relabel a replacement row.
  await f.event('restore',{revision:1});expect((await f.read()).state.annotationLibrary).toEqual([]);await page.unroute(pattern);
  await page.reload();const reopened=await disclosure(page,layout);await expect(reopened).toContainText('Saved annotation regions (0)');await expect(reopened).toContainText(f.saved.sequenceRevision.id);await expect(reopened.getByRole('button',{name:'Inspect retained region',exact:true})).toHaveCount(0);
  const response=page.waitForResponse(value=>value.request().method()==='POST'&&new URL(value.url()).pathname===path);await reopened.getByRole('button',{name:'Recover original copy request',exact:true}).click();const recovered=await json(await response);expect(recovered.id).toBe(destination.id);expectRetained(recovered,f.saved,f.work.id);
  expect(requests).toHaveLength(2);expect(requests[1]).toEqual(requests[0]);const original=await f.read();expect(original.state.sequence).toBe('AACCGGTT');expect(original.state.annotationLibrary).toEqual([]);expect(original.state.annotations).toEqual([]);
  const list=await json(await page.request.get('/api/workspaces'));expect(list.filter(item=>item.id===destination.id)).toHaveLength(1);expect(errors).toEqual([]);expect(receipt.overflow).toBe(false);
 }finally{await page.unroute(pattern);await testInfo.attach('bounded-original-copy-recovery',{body:JSON.stringify({layout,sourceId:f.work.id,destinationId:destination?.id,receipt,requests,errors}),contentType:'application/json'});}
});
