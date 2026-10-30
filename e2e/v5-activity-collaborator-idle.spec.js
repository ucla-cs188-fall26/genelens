import {test,expect} from '@playwright/test';
import {captureOptimizationInvocation} from '../shared/optimization-invocation.js';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};

// Real memberships, private numerical ledger and workspace-visible model job.
// The model is explicitly cancelled by its submitter; no trained-model claim.
// Only the idle timer is advanced; no API/provider response is substituted.
for(const layout of ['studio','immersive'])test(`${layout}: idle Activity discovers shared model jobs while collaborator computation ledgers stay private`,async({page,browser},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED collaborator idle discovery'}}));
 work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'SIMULATED-idle',sequence:'AACCGGTT',start:0,source:'SIMULATED',tracks:[]}}}))).workspace;
 const collaborator=await browser.newContext({baseURL:testInfo.project.use.baseURL});
 const {user:other}=await json(await collaborator.request.post('/api/auth/guest',{data:{}}));
 const invite=await json(await page.request.post(`/api/workspaces/${work.id}/invite`,{data:{}}));
 await json(await collaborator.request.post('/api/join',{data:{invite:invite.invite}}));
 await page.addInitScript(({actor,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));
  localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));
 },{actor:user.id,id:work.id,layout});
 const errors=[],writes=[],reads=[];let overflow=false;
 const keep=(rows,value)=>{if(rows.length<64)rows.push(value);else overflow=true;};
 page.on('pageerror',error=>keep(errors,error.message));
 page.on('request',request=>{const url=new URL(request.url());if(request.method()!=='GET'&&/(?:^\/api\/(?:optimize|research|train|generate)(?:\/|$)|\/(?:train|generate|pretrained-generate|cancel)$|\/alphafold\/(?:jobs|similarity)$)/.test(url.pathname))keep(writes,{method:request.method(),path:url.pathname});if(request.method()==='GET'&&url.pathname===`/api/workspaces/${work.id}/computation-policies`)keep(reads,url.pathname);});
 const ids=[],publicJobs=[];
 async function run(capacity){
  const current=await json(await collaborator.request.get(`/api/workspaces/${work.id}`)),requestId=crypto.randomUUID();
  const invocation=captureOptimizationInvocation({workspaceId:current.id,workspaceRevision:current.revision,state:null,historyToken:{eventCount:current.events.length,headEventId:current.events.at(-1)?.id??null},sourceLinked:false});
  const result=await json(await collaborator.request.post('/api/optimize/metabolic',{data:{metabolites:['A'],product:'out',reactions:[{id:'in',upper:capacity,stoichiometry:{A:1}},{id:'out',upper:100,stoichiometry:{A:-1}}],computation:{workspaceId:work.id,requestId,trigger:'user',invocation}}}));
  expect(result.solver).toBe('HiGHS LP / MILP');expect(result.status).toBe('Optimal');expect(result.objective).toBeCloseTo(capacity,8);expect(result.fluxes.out).toBeCloseTo(capacity,8);ids.push(requestId);return requestId;
 }
 async function publishModelJob(){
  const job=await json(await collaborator.request.post(`/api/workspaces/${work.id}/train`,{data:{pairs:[{function:'SIMULATED short construct A',dna:'AACCGGTT'},{function:'SIMULATED short construct B',dna:'TTGGCCAA'}],steps:1,maxTokens:32,computation:{trigger:'user',requestId:crypto.randomUUID()}}}));
  publicJobs.push(job.id);await json(await collaborator.request.post(`/api/workspaces/${work.id}/models/${job.id}/cancel`,{data:{}}));
  await expect.poll(async()=>{const rows=await json(await collaborator.request.get(`/api/workspaces/${work.id}/models`));return ['cancelled','failed','complete','completed'].includes(rows.find(row=>row.id===job.id)?.status);}).toBe(true);
  const observed=await json(await collaborator.request.get(`/api/workspaces/${work.id}/models`));expect(observed.find(row=>row.id===job.id).userId).toBe(other.id);
  return job.id;
 }
 try{
  await page.clock.install();await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas').first()).toHaveAttribute('data-interaction-ready','true');
  await invokeWorkspaceCommand(page,'Activity');const dialog=page.getByRole('dialog',{name:'Activity',exact:true});await expect(dialog).toBeVisible();await expect(dialog).toContainText('Monitoring: current');await expect(dialog.locator('article')).toHaveCount(0);
  const first=await run(7),publicJob=await publishModelJob(),before=reads.length;await page.clock.fastForward(60001);await expect.poll(()=>reads.length).toBeGreaterThan(before);
  await expect(dialog.locator('article').filter({hasText:publicJob})).toBeVisible();await expect(dialog.locator('article').filter({hasText:publicJob})).toContainText(other.id);await expect(dialog.locator('article').filter({hasText:first})).toHaveCount(0);
  await dialog.getByRole('button',{name:'Stop monitoring',exact:true}).click();await expect(dialog).toContainText('Monitoring stopped locally');const paused=reads.length,second=await run(9);
  await page.clock.fastForward(60001);expect(reads.length).toBe(paused);await expect(dialog.locator('article').filter({hasText:second})).toHaveCount(0);
  const ledger=await json(await collaborator.request.get(`/api/workspaces/${work.id}/computation-policies`));const numerical=ledger.runs.filter(row=>row.action==='optimization');expect(numerical.map(row=>row.id).sort()).toEqual([...ids].sort());for(const row of numerical){expect(row.userId).toBe(other.id);expect(row.status).toBe('completed');}expect(ledger.runs.filter(row=>row.action==='training').map(row=>row.jobId)).toEqual(publicJobs);
  const ownLedger=await json(await page.request.get(`/api/workspaces/${work.id}/computation-policies`));expect(ownLedger.runs).toEqual([]);
  await dialog.getByRole('button',{name:'Resume monitoring',exact:true}).click();await expect(dialog).toContainText('Monitoring: current');await expect(dialog.locator('article').filter({hasText:publicJob})).toBeVisible();await expect(dialog.locator('article').filter({hasText:second})).toHaveCount(0);
  const final=await json(await collaborator.request.get(`/api/workspaces/${work.id}`));for(const key of ['sequence','reference','sequenceRevision','annotations','tracks'])expect(final.state[key]).toEqual(work.state[key]);expect(final.events.filter(event=>!work.events.some(old=>old.id===event.id)&&event.type!=='training')).toEqual([]);expect(writes).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);
  await testInfo.attach('idle-collaborator-activity',{body:await page.screenshot({path:testInfo.outputPath('idle-collaborator-activity.png')}),contentType:'image/png'});
 }finally{await testInfo.attach('idle-discovery-receipt',{body:JSON.stringify({layout,workspaceId:work.id,actor:user.id,collaborator:other.id,ids,publicJobs,reads:reads.length,writes,errors,overflow,scope:'Actual private HiGHS computations stay actor-private; genuine workspace model job explicitly cancelled by submitter is discovered after idle. Timer advanced; no trained model/external-provider/device/performance claim.'}),contentType:'application/json'});await collaborator.close();}
});
