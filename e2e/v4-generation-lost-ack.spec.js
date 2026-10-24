import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
import {dispatchComputation} from '../server/computation-policy.js';
import {installModelRoutes} from '../server/model-routes.js';
import {createWorkspaceModelEventRecorder} from '../server/workspace-model-events.js';

// Controlled HTTP fixture with the actual generation route, reservation ledger
// and model-event recorder. Persistence is captured in memory, not a server/disk
// restart test; inference is a bounded explicit provider stub, never Python/ML.
for(const layout of ['Studio','Immersive'])test(`${layout}: lost generation response reload recovers original ledger identity without another provider execution`,async({page})=>{
 const user={id:`generation-user-${layout}`,guest:false,name:'Generation recovery fixture'},id=`generation-${layout}`;
 const initial=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'original-generation',start:0,sequence:'ACGT'.repeat(24),tracks:[],source:'SIMULATED'}});
 initial.view={...initial.view,panel:'training',center:48,span:72};initial.models=[{id:'controlled-adapter',status:'complete',createdAt:1,metrics:{steps:1}}];
 const work={id,owner:user.id,name:'Generation lost acknowledgement',initial:structuredClone(initial),state:structuredClone(initial),events:[],revision:0,members:[user],computationRuns:[]};
 let providers=0,posts=0,dropped=false;const durable=[],handlers=new Map(),pageErrors=[];page.on('pageerror',error=>pageErrors.push(error.message));
 const save=async()=>durable.push(structuredClone(work));
 const recorder=createWorkspaceModelEventRecorder({applyAction,reconcileComputationJob:()=>false,save,broadcast(){},randomUUID:()=>crypto.randomUUID(),now:()=>Date.now()});
 installModelRoutes({get(){},post(path,...callbacks){handlers.set(path,callbacks.at(-1));}},{authorize(){},limited(){},workspace:()=>work,progress:value=>value,save,dispatchComputation,recordModelEvent:recorder,generate:async()=>{providers++;return {sequence:'TTAACCGG',limitations:'SIMULATED provider fixture; not validated biology.',executionApplication:{name:'Controlled provider',revision:'original-generation-provider'}};}});
 await page.addInitScript(({userId,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase()}));},{userId:user.id,layout});
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;let data;
  if(request.method()==='POST'&&path===`/api/workspaces/${id}/generate`){
   expect(request.postDataJSON().temperature).toBe(0.735);
   posts++;let output;await handlers.get('/api/workspaces/:id/generate')({body:request.postDataJSON(),auth:{user,userId:user.id}},{json:value=>{output=value;}});
   expect(work.computationRuns[0].status).toBe('completed');expect(durable.at(-1).computationRuns[0].output.sequence).toBe('TTAACCGG');
   if(!dropped){dropped=true;return route.abort('connectionreset');}return route.fulfill({json:output});
  }
  if(request.method()==='POST'&&path.endsWith('/events')){
   const body=request.postDataJSON(),event={...body,userId:user.id,userName:user.name,time:Date.now(),revision:work.revision+1};work.state=applyAction(work.state,event);work.events.push(event);work.revision++;return route.fulfill({json:{workspace:work,event}});
  }
  if(request.method()!=='GET')return route.fulfill({status:400,json:{error:'Unexpected fixture mutation'}});
  if(path==='/api/auth/me')data={user};else if(path==='/api/workspaces')data=[work];else if(path===`/api/workspaces/${id}`)data=work;
  else if(path.endsWith('/models'))data=work.state.models;
  else if(path.endsWith('/computation-policies'))data={policies:[],runs:work.computationRuns.map(({input,output,...summary})=>summary)};
  else if(path.includes('/computation-runs/')){const record=work.computationRuns.find(item=>path.endsWith('/'+item.id));if(!record)return route.fulfill({status:404,json:{error:'Original run not found'}});data=record;}
  else if(path==='/api/organisms'||path.endsWith('/chromosomes')||/\/(similarity|jobs)$/.test(path))data=[];
  else return route.fulfill({status:404,json:{error:'Unsupported fixture read'}});
  return route.fulfill({json:data});
 });
 const openGeneration=async()=>{await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill('Generate candidate');await palette.getByRole('button',{name:'Generate candidate',exact:true}).click();};
 await page.goto('/');await openGeneration();await expect(page.getByRole('combobox',{name:'Trained model',exact:true})).toHaveValue('controlled-adapter');
 await page.getByRole('textbox',{name:'Desired function',exact:true}).fill('Original immutable objective');
 const temperature=page.getByRole('textbox',{name:'Generation temperature',exact:true}),generate=page.getByRole('button',{name:'Generate DNA',exact:true});
 await expect(temperature).toHaveValue('0');await temperature.fill('');await expect(generate).toBeDisabled();await temperature.press('Enter');await expect(temperature).toHaveValue('');
 await temperature.press('Escape');await expect(temperature).toHaveValue('0');await temperature.fill('-');await expect(temperature).toHaveValue('-');await expect(generate).toBeDisabled();
 await temperature.fill('0.735');await expect(generate).toBeDisabled();await temperature.hover();await page.mouse.wheel(0,-120);await expect(temperature).toHaveValue('0.735');expect(posts).toBe(0);expect(work.computationRuns).toHaveLength(0);
 await temperature.press('Enter');await expect(generate).toBeEnabled();await expect(temperature).toHaveValue('0.735');expect(posts).toBe(0);
 await page.getByRole('button',{name:'Generate DNA',exact:true}).click();
 const journalKey=`biolens:generation-submission:v1:${JSON.stringify([user.id,id])}`;
 await expect.poll(()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null')?.records?.at(-1)?.status,journalKey)).toBe('dispatched');
 await expect.poll(()=>providers).toBe(1);const original=work.computationRuns[0].id;
 await page.reload();await openGeneration();await expect(page.getByRole('button',{name:'Inspect original generation status',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Inspect original generation status',exact:true}).click();await expect(page.locator('.sequence-result')).toHaveText('TTAACCGG');
 const download=page.waitForEvent('download');await page.getByRole('button',{name:'Export proposal and run inputs',exact:true}).click();const stream=await(await download).createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);const result=JSON.parse(Buffer.concat(chunks).toString());
 expect(result.manifest.id).toBe(original);expect(result.manifest.workspaceId).toBe(id);expect(result.manifest.inputs.function).toBe('Original immutable objective');expect(result.manifest.source.sequence).toBe(initial.sequence);
 expect(result.manifest.inputs.temperature).toBe(0.735);
 expect(result.manifest.application.revision).toBe('original-generation-provider');expect(providers).toBe(1);expect(posts).toBe(1);expect(work.computationRuns).toHaveLength(1);expect(work.state.sequence).toBe(initial.sequence);
 expect(pageErrors).toEqual([]);
});
