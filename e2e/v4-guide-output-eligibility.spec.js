import {test,expect} from '@playwright/test';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';

for(const layout of ['studio','immersive'])test(`${layout}: failed saved guide output remains inspectable but cannot render a scientific complex`,async({page})=>{
  const {user}=await (await page.request.post('/api/auth/guest',{data:{}})).json();
  let work=await (await page.request.post('/api/workspaces',{data:{name:'Guide completion eligibility'}})).json();
  const sequence='ACGT'.repeat(24),errors=[];
  async function event(type,payload){const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;}
  await event('load',{genome:'custom',chrom:'guide-status',start:0,sequence,source:'SIMULATED',tracks:[]});
  for(const status of ['completed','failed']){
    const result={status,feasible:status==='completed',selected:[{id:`${status}-guide-fixture`,chrom:'guide-status',position:30,sequence:sequence.slice(30,50),strand:'+',nuclease:'SpCas9'}]};
    const input={sequence,fixture:'Recorded synthetic output, not solver validation'};
    const manifest=finishAnalysisRun(await createAnalysisRun({module:'population-crispr',input,state:work.state,workspaceId:work.id}),status,{output:result});
    await event('analysis',{kind:'population-crispr',input,result,manifest});
  }
  // These later successful outputs deliberately resemble a guide geometrically,
  // but their declared adapters do not authorize genomic guide rendering.
  for(const [module,scope] of [['ancestry','scenario'],['unknown-tool','sequence']]){
    const result={status:'completed',selected:[{id:`${module}-false-guide`,chrom:'guide-status',position:30,sequence:sequence.slice(30,50),strand:'+',nuclease:'SpCas9'}]};
    const input={sequence,fixture:'Explicit non-guide adapter negative control'};
    const manifest=finishAnalysisRun(await createAnalysisRun({module,scope,input,state:work.state,workspaceId:work.id}),'completed',{output:result});
    await event('analysis',{kind:module,input,result,manifest});
  }
  await event('view',{center:40,span:72,sceneLevel:'sequence',geneView:false,dockOpen:false,camera:{position:[0,0,28],target:[0,0,0]}});
  const originalRuns=structuredClone(work.state.analyses);
  await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:work.id,layout});
  page.on('pageerror',error=>errors.push(error.message));await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await expect(page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout==='studio'?'Studio':'Immersive',exact:true})).toHaveAttribute('aria-pressed','true');
  const success=page.getByText('SpCas9 · completed-guide-fixture · schematic',{exact:true}),failed=page.getByText('SpCas9 · failed-guide-fixture · schematic',{exact:true});
  await expect(success).toBeVisible();await expect(failed).toHaveCount(0);
  for(const module of ['ancestry','unknown-tool'])await expect(page.getByText(`SpCas9 · ${module}-false-guide · schematic`,{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Optimization studio',exact:true}).click();
  await page.locator('.saved-analyses > button').filter({hasText:'Population-aware CRISPR'}).filter({hasText:'failed'}).click();
  const promise=page.waitForEvent('download');await page.getByRole('button',{name:'Export solution',exact:true}).click();
  const stream=await (await promise).createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);
  const exported=JSON.parse(Buffer.concat(chunks).toString());expect(exported.manifest.status).toBe('failed');expect(exported.result.selected[0].id).toBe('failed-guide-fixture');
  await page.getByRole('button',{name:'Close tool panel',exact:true}).click();await expect(success).toHaveCount(0);await expect(failed).toHaveCount(0);
  for(const module of ['ancestry','unknown-tool'])await expect(page.getByText(`SpCas9 · ${module}-false-guide · schematic`,{exact:true})).toHaveCount(0);
  const current=await (await page.request.get(`/api/workspaces/${work.id}`)).json();expect(current.state.analyses).toEqual(originalRuns);expect(current.state.sequence).toBe(sequence);expect(errors).toEqual([]);
});
