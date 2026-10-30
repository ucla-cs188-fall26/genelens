import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';

const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
for(const layout of ['studio','immersive'])test(`${layout}: owner cancels a collaborator's real training process despite a lost acknowledgement`,async({page,browser},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED live model cancellation'}}));
 work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'SIMULATED-cancel',start:0,sequence:'AACCGGTT',source:'SIMULATED',tracks:[]}}}))).workspace;
 const collaborator=await browser.newContext({baseURL:testInfo.project.use.baseURL}),viewer=await browser.newContext({baseURL:testInfo.project.use.baseURL});
 let job,issued=false,cancelPosts=0,realAcknowledgement;const errors=[];
 const models=()=>page.request.get(`/api/workspaces/${work.id}/models`).then(json);
 try{
  const {user:other}=await json(await collaborator.request.post('/api/auth/guest',{data:{}}));
  let invitation=await json(await page.request.post(`/api/workspaces/${work.id}/invite`,{data:{role:'editor'}}));await json(await collaborator.request.post('/api/join',{data:{invite:invitation.invite}}));
  await json(await viewer.request.post('/api/auth/guest',{data:{}}));invitation=await json(await page.request.post(`/api/workspaces/${work.id}/invite`,{data:{role:'viewer'}}));await json(await viewer.request.post('/api/join',{data:{invite:invitation.invite}}));
  await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{actor:user.id,id:work.id,layout});
  page.on('pageerror',error=>errors.push(error.message));await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');const originalCanvas=await canvas.elementHandle();
  const before=await json(await page.request.get(`/api/workspaces/${work.id}`));
  job=await json(await collaborator.request.post(`/api/workspaces/${work.id}/train`,{data:{pairs:[{function:'SIMULATED A',dna:'AACCGGTT'},{function:'SIMULATED B',dna:'TTGGCCAA'}],steps:500,maxTokens:32,computation:{trigger:'user',requestId:crypto.randomUUID()}}}));
  // Positive setup loads the real cached model and its Python dependencies;
  // it is not a UI latency assertion. The original 120-second case limit and
  // all subsequent interaction/termination deadlines remain unchanged.
  let running;await expect.poll(async()=>{running=(await models()).find(row=>row.id===job.id);return running?.status==='training'&&running.step>=1&&Number.isFinite(running.loss)&&running.parameters>0&&Number.isSafeInteger(running.pid)&&running.pid>0;},{timeout:90000}).toBe(true);
  expect(running.userId).toBe(other.id);expect(running.workspaceId).toBe(work.id);expect(running.inputHash).toMatch(/^[a-f0-9]{64}$/);const pid=running.pid;expect(()=>process.kill(pid,0)).not.toThrow();
  const cancelPath=`/api/workspaces/${work.id}/models/${job.id}/cancel`;
  const denied=await viewer.request.post(cancelPath,{data:{}});expect(denied.status()).toBe(403);expect((await models()).find(row=>row.id===job.id).cancellation).toBeUndefined();
  await invokeWorkspaceCommand(page,'Activity');let dialog=page.getByRole('dialog',{name:'Activity',exact:true});await dialog.getByRole('button',{name:'Refresh activity',exact:true}).click();let row=dialog.locator('article').filter({hasText:job.id});await expect(row).toContainText(other.id);
  await page.route('**'+cancelPath,async route=>{expect(route.request().method()).toBe('POST');expect(route.request().postDataJSON()).toEqual({});cancelPosts++;expect(cancelPosts).toBe(1);issued=true;const response=await route.fetch();expect(response.ok(),await response.text()).toBeTruthy();realAcknowledgement=await response.json();await route.fulfill({response,status:503,json:{error:'SIMULATED lost cancellation acknowledgement after genuine dispatch'}});});
  await row.getByRole('button',{name:'Request cancellation of HuggingFaceTB/SmolLM2-135M',exact:true}).click();await expect(dialog).toContainText('Original cancellation acknowledgement unconfirmed.');
  let stopped;await expect.poll(async()=>{stopped=(await models()).find(record=>record.id===job.id);return stopped?.status==='cancelled'&&stopped.cancellation?.status==='confirmed';}).toBe(true);
  await expect.poll(()=>{try{process.kill(pid,0);return true;}catch(error){if(error.code==='ESRCH')return false;throw error;}}).toBe(false);
  expect(realAcknowledgement.id).toBe(job.id);expect(realAcknowledgement.workspaceId).toBe(work.id);expect(stopped.inputHash).toBe(running.inputHash);
  await dialog.getByRole('button',{name:'Refresh activity',exact:true}).click();await expect(row).toContainText('models · cancelled');await expect(row).toContainText('Cancellation: confirmed.');await expect(row).not.toContainText('A request or unknown outcome is not confirmed cancellation.');await expect(dialog).toContainText('inspect the current job status.');await expect(dialog).toContainText('Refreshing job status does not recover the original request acknowledgement.');await expect(dialog).not.toContainText('a refreshed observation alone does not prove termination.');await expect(row.getByRole('button',{name:/^Request cancellation/})).toHaveCount(0);
  await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();await invokeWorkspaceCommand(page,'Activity');dialog=page.getByRole('dialog',{name:'Activity',exact:true});row=dialog.locator('article').filter({hasText:job.id});await expect(row).toContainText('models · cancelled');await expect(dialog).toContainText('Original cancellation acknowledgement unconfirmed.');await expect(row.getByRole('button',{name:/^Request cancellation/})).toHaveCount(0);expect(cancelPosts).toBe(1);
  expect(await canvas.evaluate((node,original)=>node===original&&node.isConnected,originalCanvas)).toBe(true);await originalCanvas.dispose();
  const after=await json(await page.request.get(`/api/workspaces/${work.id}`));for(const key of ['sequence','reference','sequenceRevision','tracks','annotations','freeformAnnotations'])expect(after.state[key]).toEqual(before.state[key]);
  const trainingEvents=after.events.filter(event=>event.type==='training');expect(trainingEvents.length).toBeGreaterThanOrEqual(2);expect(trainingEvents.every(event=>event.userId===other.id||event.userId===user.id)).toBe(true);expect(errors).toEqual([]);
  await testInfo.attach('actual-model-cancellation',{body:JSON.stringify({layout,jobId:job.id,submitter:other.id,running,realAcknowledgement,stopped,cancelPosts,scope:'Actual local training step and process termination. Only browser acknowledgement is faulted. Refreshed terminal job does not reconstruct the lost original acknowledgement; no repeat cancellation.'}),contentType:'application/json'});await page.screenshot({path:testInfo.outputPath('actual-model-cancelled.png')});
 }finally{
  if(job&&!issued){await page.request.post(`/api/workspaces/${work.id}/models/${job.id}/cancel`,{data:{}});await expect.poll(async()=>['cancelled','complete','completed','failed'].includes((await models()).find(row=>row.id===job.id)?.status)).toBe(true);}
  if(job&&issued)await expect.poll(async()=>['cancelled','complete','completed','failed'].includes((await models()).find(row=>row.id===job.id)?.status),'An unknown acknowledgement must not leave the fixture process running or cause a blind repeat.').toBe(true);
  await collaborator.close();await viewer.close();
 }
});
