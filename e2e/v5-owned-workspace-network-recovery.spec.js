import {test,expect} from '@playwright/test';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};

// Real guest, original workspace/native serializer and socket. Only one GET
// fails at transport. No source certificate, ACK, role, job or POST is simulated.
for(const [layout,fault] of [['studio','http503'],['immersive','network']])test(`${layout}: current owned workspace survives ${fault} and explicit saved-read retry`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED owned source network recovery'}}));
 const sequence='C'.repeat(96);
 for(const [type,payload] of [['load',{genome:'custom',chrom:'SIMULATED-network-recovery',start:0,sequence,source:'SIMULATED transport fixture',tracks:[]}],['view',{center:48,span:72,sceneLevel:'sequence',dockOpen:false,camera:null}]])work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
 const other=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED retained source while reopening original'}}));
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{actor:user.id,id:work.id,layout});
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{actor:user.id,id:other.id,layout});
 let gets=0,armed=false,failed=false,release;const gate=new Promise(resolve=>release=resolve),errors=[],posts=[],jobs=[];
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()!=='POST')return;const path=new URL(request.url()).pathname;if(path===`/api/workspaces/${work.id}/events`)posts.push(request.postDataJSON());if(/^\/api\/(optimize|research|train|generate)(\/|$)/.test(path))jobs.push(path);});
 await page.route(`**/api/workspaces/${work.id}`,async route=>{if(route.request().method()!=='GET')return route.continue();gets++;if(!armed)return route.continue();armed=false;await gate;failed=true;if(fault==='network')return route.abort('failed');return route.fulfill({status:503,contentType:'text/plain',body:'SIMULATED upstream unavailable'});});
 let originalCanvas;
 try{
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expectWorkspaceSaved(page,layout);
  await invokeWorkspaceCommand(page,'Open workspace controls');const picker=page.getByRole('combobox',{name:'Select workspace',exact:true});await expect(picker).toBeVisible();await picker.selectOption(other.id);await expectWorkspaceSaved(page,layout);await expect(picker).toHaveValue(other.id);originalCanvas=await canvas.elementHandle();
  const postIds=posts.map(row=>row.id),beforeFaultGets=gets;armed=true;await picker.selectOption(work.id);await expect.poll(()=>gets).toBeGreaterThan(beforeFaultGets);release();await expect.poll(()=>failed).toBe(true);const retry=page.getByRole('button',{name:'Retry saved workspace',exact:true});await expect(retry).toBeVisible();await expect(retry).toBeEnabled();await expect(picker).toHaveValue(other.id);
  if(fault==='http503')await expect(page.locator('.saved-workspace-read-status')).toContainText('HTTP 503');
  expect(await canvas.evaluate((node,original)=>node===original&&node.isConnected,originalCanvas)).toBe(true);
  await retry.click();await expectWorkspaceSaved(page,layout);await expect(retry).toHaveCount(0);await expect(picker).toHaveValue(work.id);expect(gets).toBeGreaterThanOrEqual(beforeFaultGets+2);expect(posts.map(row=>row.id)).toEqual(postIds);expect(jobs).toEqual([]);expect(errors).toEqual([]);
  const final=await json(await page.request.get(`/api/workspaces/${work.id}`));expect(final.state.sequence).toBe(sequence);expect(final.events).toEqual(work.events);expect(final.revision).toBe(work.revision);expect(await canvas.evaluate((node,original)=>node===original&&node.isConnected,originalCanvas)).toBe(true);
 }finally{release();await testInfo.attach('owned-source-network-recovery',{body:JSON.stringify({layout,fault,gets,failed,posts,jobs,errors,scope:'Real native workspace; one failed GET; explicit original Retry. No uncertain POST replay or live biology claim.'}),contentType:'application/json'});await testInfo.attach('recovered-workspace',{body:await page.screenshot(),contentType:'image/png'});await originalCanvas?.dispose();}
});
