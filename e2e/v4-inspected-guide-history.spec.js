import {test,expect} from '@playwright/test';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';

// Actual authenticated documents/events and UI inspection/history seeking.
// Saved results are declared synthetic fixtures, not newly executed solvers.
for(const layout of ['studio','immersive'])test(`${layout}: live inspected future guide cannot enter an earlier same-DNA history scene`,async({page})=>{
  const {user}=await (await page.request.post('/api/auth/guest',{data:{}})).json();
  let work=await (await page.request.post('/api/workspaces',{data:{name:'Inspected guide history'}})).json();
  const sequence='ACGT'.repeat(24),scientific=[],errors=[];
  async function event(type,payload){const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;return work.revision;}
  await event('load',{genome:'custom',chrom:'history-guide',start:0,sequence,source:'SIMULATED',tracks:[]});
  const beforeRuns=await event('view',{center:40,span:72,sceneLevel:'sequence',geneView:false,dockOpen:false,panel:'explore',camera:{position:[0,0,28],target:[0,0,0]}});
  const sequenceRevision=work.state.sequenceRevision.id;
  async function savedRun(id,position){
    const result={status:'completed',selected:[{id,chrom:'history-guide',position,sequence:sequence.slice(position,position+20),strand:'+',nuclease:'SpCas9'}]};
    const input={sequence,fixture:'Saved synthetic guide for scene-history ownership'};
    const manifest=finishAnalysisRun(await createAnalysisRun({module:'population-crispr',input,state:work.state,workspaceId:work.id}),'completed',{output:result});
    const revision=await event('analysis',{kind:'population-crispr',input,result,manifest});
    return {manifest,revision};
  }
  const past=await savedRun('past-guide-history',25),future=await savedRun('future-guide-history',35);
  expect(work.state.sequenceRevision.id).toBe(sequenceRevision);expect(past.manifest.source.sequence).toBe(future.manifest.source.sequence);expect(past.manifest.source.revision).toBe(future.manifest.source.revision);
  await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:work.id,layout});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(request.method()==='POST'&&/\/api\/(?:optimize\/|workspaces\/[^/]+\/(?:research\/|train$|generate$|alphafold\/(?:jobs|similarity)$))/.test(new URL(request.url()).pathname))scientific.push(request.url());});
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await expect(page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout==='studio'?'Studio':'Immersive',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Optimization studio',exact:true}).click();
  // Saved runs are newest first. This invokes the real onInspectRun path; no
  // React state injection or manifest rewrite is used to select the future run.
  await page.locator('.saved-analyses > button').filter({hasText:'Population-aware CRISPR'}).first().click();
  const downloaded=page.waitForEvent('download');await page.getByRole('button',{name:'Export solution',exact:true}).click();
  const stream=await (await downloaded).createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);
  expect(JSON.parse(Buffer.concat(chunks).toString()).manifest.id).toBe(future.manifest.id);
  await page.getByRole('button',{name:'Close tool panel',exact:true}).click();
  const futureLabel=page.getByText('SpCas9 · future-guide-history · schematic',{exact:true}),pastLabel=page.getByText('SpCas9 · past-guide-history · schematic',{exact:true});
  await expect(futureLabel).toBeVisible();await expect(pastLabel).toHaveCount(0);
  await page.getByRole('button',{name:'Version history',exact:true}).click();
  async function seek(revision){await page.getByRole('slider',{name:'History revision',exact:true}).fill(String(revision));await expect(page.getByRole('region',{name:'Historical playback'})).toContainText(`Revision ${revision}`);}
  await seek(beforeRuns);await expect(futureLabel).toHaveCount(0);await expect(pastLabel).toHaveCount(0);
  await seek(past.revision);await expect(pastLabel).toBeVisible();await expect(futureLabel).toHaveCount(0);
  await seek(future.revision);await expect(futureLabel).toBeVisible();await expect(pastLabel).toHaveCount(0);
  await seek(beforeRuns);await expect(futureLabel).toHaveCount(0);await expect(pastLabel).toHaveCount(0);
  const current=await (await page.request.get(`/api/workspaces/${work.id}`)).json();
  expect(current.state.sequence).toBe(sequence);expect(current.state.sequenceRevision.id).toBe(sequenceRevision);
  expect(current.state.analyses.map(run=>run.manifest.id)).toEqual([past.manifest.id,future.manifest.id]);
  expect(scientific).toEqual([]);expect(errors).toEqual([]);
});
