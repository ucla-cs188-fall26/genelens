import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
import {dispatchComputation,installComputationPolicyRoutes} from '../server/computation-policy.js';
import {createWorkspacePersistence} from '../server/workspace-persistence.js';
import {generationArchiveFixtureWorkspace} from './helpers/generation-archive-fixture-workspace.js';
import {researchProjects} from '../shared/research-examples.js';

async function exported(page,button){
 const pending=page.waitForEvent('download');await button.click();
 const stream=await(await pending).createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);
 return JSON.parse(Buffer.concat(chunks).toString());
}

// Actual computation reservation/identity verification, ledger routes, model
// events and atomic workspace persistence. The controlled solver only tests
// lifecycle/presentation ownership; it makes no scientific efficacy claim.
for(const layout of ['Studio','Immersive'])for(const action of ['optimization','research'])test(`${layout}: newer ${action} history remains selected when authorized original computations complete`,async({page},testInfo)=>{
 test.setTimeout(90000);
 const user={id:`completion-${layout}-${action}`,name:'Completion ownership fixture',guest:false},id=`completion-work-${layout}-${action}`,kind=action==='optimization'?'motif':'rare',provider=action==='optimization'?'local-optimizer':'local-research';
 const initial=applyAction(initialState(),{id:'original-source',type:'load',payload:{genome:'custom',chrom:'original-A',start:0,sequence:'ACGT'.repeat(24),tracks:[],source:'SIMULATED'}});
 initial.view={...initial.view,panel:action==='optimization'?'analysis':'research',center:48,span:72};
 const {work,database,publicWork}=generationArchiveFixtureWorkspace(user,id,initial),handlers=new Map(),errors=[],pending=[],operations=[],posts=[];
 const directory=testInfo.outputPath('controlled-workspace'),persistence=createWorkspacePersistence({directory,getDatabase:()=>database});await persistence.load();
 const save=()=>persistence.save({workspaceIds:[id]});await save();
 const baselineInput={kind,input:{sequence:initial.sequence,pattern:'GT',marker:'original-history-B'}};
 const baselineOutput={status:'completed',marker:'original-history-B',metrics:{fixture:'Controlled lifecycle only'},explanation:'Controlled fixture, not biological validation.'};
 await dispatchComputation({workspace:work,userId:user.id,action,provider,input:baselineInput,context:initial,authorization:{trigger:'user',requestId:'original-history-B'},persist:save,execute:async()=>baselineOutput});
 let holdSummaries=false,summaryReadsHeld=0,releaseSummaries;const summaryGate=new Promise(resolve=>releaseSummaries=resolve);
 const app={get:(path,...callbacks)=>handlers.set('GET '+path,callbacks.at(-1)),post:(path,...callbacks)=>handlers.set('POST '+path,callbacks.at(-1))};
 installComputationPolicyRoutes(app,{authorize(){},workspace:()=>work,persist:save});
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(({userId,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase()}));},{userId:user.id,layout});
 await page.context().route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname,method=request.method();
  try{
   if(method==='POST'&&path===`/api/workspaces/${id}/events`){
    const body=request.postDataJSON(),event={...body,userId:user.id,userName:user.name,time:Date.now(),revision:work.revision+1};work.state=applyAction(work.state,event);work.events.push(event);work.revision++;await save();return route.fulfill({json:{workspace:publicWork(),event}});
   }
   if(method==='POST'&&path===(action==='optimization'?`/api/optimize/${kind}`:`/api/workspaces/${id}/research/${kind}`)){
    const body=request.postDataJSON();posts.push({path,body});
    const {computation,...data}=body,input=action==='optimization'?{kind,input:data}:{kind,input:body.input},authorization=action==='optimization'?computation:{...computation,requestId:body.runId};
    const operation=dispatchComputation({workspace:work,userId:user.id,action,provider,input,context:work.state,authorization,persist:save,execute:async run=>{
     let release;const gate=new Promise(resolve=>release=resolve);pending.push({id:run.id,input:structuredClone(run.input),release});await gate;
     return {status:'completed',marker:run.input.input.marker,metrics:{fixture:'Controlled original A'},explanation:'Controlled fixture, not biological validation.'};
    }});operations.push(operation);return route.fulfill({json:await operation});
   }
   for(const [pattern,handler]of handlers){
    const [verb,template]=pattern.split(' '),names=[],expression=template.replace(/:([A-Za-z]+)/g,(_whole,name)=>{names.push(name);return '([^/]+)';}),match=path.match(new RegExp('^'+expression+'$'));
    if(verb===method&&match){
     if(method==='GET'&&path.endsWith('/computation-policies')&&holdSummaries){summaryReadsHeld++;await summaryGate;}
     let output,status=200;const response={json:value=>{output=value;},status:value=>{status=value;return response;}};
     await handler({body:method==='POST'?request.postDataJSON():undefined,params:Object.fromEntries(names.map((name,index)=>[name,match[index+1]])),auth:{user,userId:user.id}},response);return route.fulfill({status,json:output});
    }
   }
   let data;
   if(method!=='GET')return route.fulfill({status:400,json:{error:'Unexpected fixture mutation'}});
   if(path==='/api/auth/me')data={user};else if(path==='/api/workspaces')data=[publicWork()];else if(path===`/api/workspaces/${id}`)data=publicWork();
   else if(path==='/api/organisms'||path==='/api/research/artifacts'||path.endsWith('/chromosomes')||/\/(models|similarity|jobs)$/.test(path))data=[];
   else return route.fulfill({status:404,json:{error:'Unsupported controlled read'}});
   return route.fulfill({json:data});
  }catch(error){return route.fulfill({status:error.status||500,json:{error:error.message}});}
 });
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());
  await page.getByRole('button',{name:action==='optimization'?'Optimization studio':'Research prototypes',exact:true}).click();
  await page.getByRole('button',{name:action==='optimization'?'Motif detection':researchProjects.find(([id])=>id===kind)[1],exact:true}).click();
  const panel=page.locator('.tool-drawer'),editor=panel.locator(action==='optimization'?'#solver-input':'#research-input'),run=panel.locator('button.run-solver'),idleName=action==='optimization'?'Run optimization':'Run research model',busyName=action==='optimization'?'Solving…':'Running research model…',download=panel.getByRole('button',{name:action==='optimization'?'Export solution':'Export research result',exact:true});
  await expect(run).toHaveCount(1);
  const historySummary=panel.locator('summary').filter({hasText:/^Durable computation history/}),history=historySummary.locator('..');await expect(historySummary).toHaveCount(1);
  for(const phase of [0,1]){
   const originalInput={sequence:initial.sequence,pattern:phase?'CG':'AC',marker:`authorized-original-A-${phase}`};await editor.fill(JSON.stringify(originalInput));await expect(run).toBeEnabled();await expect(run).toHaveAccessibleName(idleName);
   if(phase===1)holdSummaries=true;
   await run.click();
   if(phase===1){await expect.poll(()=>summaryReadsHeld).toBeGreaterThan(0);expect(posts).toHaveLength(1);await expect(run).toBeDisabled();await expect(run).toHaveAccessibleName(busyName);}
   else await expect.poll(()=>pending.length).toBe(1);
   if(!await history.evaluate(element=>element.open))await historySummary.click();
   await history.locator(':scope > div').filter({hasText:'original-history-B'}).getByRole('button',{name:'Inspect recorded output',exact:true}).click();
   const selected=await exported(page,download);expect(selected.manifest.id).toBe('original-history-B');expect(selected.result).toEqual(baselineOutput);expect(selected.manifest.inputs).toEqual(baselineInput.input);
   if(phase===1){holdSummaries=false;releaseSummaries();await expect.poll(()=>pending.length).toBe(2);}
   const original=pending[phase];expect(original.input).toEqual({kind,input:originalInput});expect(work.computationRuns.find(record=>record.id===original.id).status).toBe('running');
   // Controlled HTTP/persistence does not emulate a collaboration socket. An
   // exact operation ACK, not the online-only footer, proves this save finished.
   const eventType=action==='optimization'?'analysis':'research';
   const acknowledged=page.waitForResponse(response=>{
    const request=response.request();if(request.method()!=='POST'||new URL(request.url()).pathname!==`/api/workspaces/${id}/events`)return false;
    const body=request.postDataJSON();return body.type===eventType&&body.payload?.manifest?.id===original.id;
   });
   original.release();
   const response=await acknowledged;expect(await response.finished()).toBeNull();expect(response.ok(),await response.text()).toBeTruthy();
   const submitted=response.request().postDataJSON(),ack=await response.json();
   expect(ack.event.id).toBe(submitted.id);expect(ack.event.type).toBe(eventType);expect(ack.event.userId).toBe(user.id);expect(ack.event.revision).toBe(submitted.revision+1);
   expect(ack.event.payload.input).toEqual(originalInput);expect(ack.event.payload.result).toEqual({status:'completed',marker:originalInput.marker,metrics:{fixture:'Controlled original A'},explanation:'Controlled fixture, not biological validation.'});
   expect(ack.event.payload.manifest.id).toBe(original.id);expect(ack.event.payload.manifest.inputs).toEqual(originalInput);expect(ack.event.payload.manifest.workspaceId).toBe(id);expect(ack.event.payload.manifest.status).toBe('completed');
   expect(ack.workspace.id).toBe(id);expect(ack.workspace.revision).toBe(ack.event.revision);expect(ack.workspace.state.sequence).toBe(initial.sequence);
   await expect.poll(()=>work.events.filter(event=>event.type===(action==='optimization'?'analysis':'research')&&event.payload.manifest.id===original.id).length).toBe(1);
   await expect(run).toBeEnabled();await expect(run).toHaveAccessibleName(idleName);
   const retained=await exported(page,download);expect(retained.manifest.id).toBe('original-history-B');expect(retained.result).toEqual(baselineOutput);expect(retained.manifest.inputs).toEqual(baselineInput.input);expect(posts).toHaveLength(phase+1);expect(pending).toHaveLength(phase+1);
   const ledger=work.computationRuns.filter(record=>record.id===original.id);expect(ledger).toHaveLength(1);expect(ledger[0].status).toBe('completed');expect(ledger[0].input).toEqual({kind,input:originalInput});expect(ledger[0].output.marker).toBe(originalInput.marker);
   const event=work.events.find(event=>event.type===(action==='optimization'?'analysis':'research')&&event.payload.manifest.id===original.id);expect(event.payload.input).toEqual(originalInput);expect(event.payload.result.marker).toBe(originalInput.marker);expect(event.payload.manifest.inputs).toEqual(originalInput);
  }
  expect(work.state.sequence).toBe(initial.sequence);expect(work.computationRuns).toHaveLength(3);expect(errors).toEqual([]);
  const restored=await createWorkspacePersistence({directory}).load();expect(restored.workspaces[id].computationRuns.map(record=>({id:record.id,input:record.input,status:record.status}))).toEqual(work.computationRuns.map(record=>({id:record.id,input:record.input,status:record.status})));
 }finally{holdSummaries=false;releaseSummaries();pending.forEach(item=>item.release());await Promise.allSettled(operations);}
});
