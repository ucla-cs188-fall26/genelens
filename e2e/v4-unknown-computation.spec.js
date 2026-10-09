import {test,expect} from '@playwright/test';
import {inputHash} from '../shared/analysis-run.js';

for(const family of ['optimization','research'])test(`${family}: lost response reconciles exact unknown identity without resubmission`,async({page})=>{
  const auth=await page.request.post('/api/auth/guest',{data:{}});const {user}=await auth.json();
  let work=await(await page.request.post('/api/workspaces',{data:{name:'Unknown outcome fixture'}})).json();
  const loaded=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'unknown-fixture',start:0,sequence:'ACGTACGT',tracks:[]}}});expect(loaded.ok()).toBeTruthy();work=(await loaded.json()).workspace;
  await page.addInitScript(({userId,id})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:id}));},{userId:user.id,id:work.id});
  let record=null;const submissions=[],reconciliations=[];
  const optimization=family==='optimization',kind=optimization?'motif':'rare';
  // Deterministic ambiguous adapter/ledger, not a real remote timeout. Workspace
  // auth/history and the application recovery path remain real.
  await page.route(optimization?'**/api/optimize/motif':`**/api/workspaces/${work.id}/research/rare`,async route=>{
    const body=route.request().postDataJSON();submissions.push(body);
    const {computation,...input}=body;
    const declared={kind,input:optimization?input:body.input};
    record={id:optimization?computation.requestId:body.runId,workspaceId:work.id,action:family,provider:optimization?'local-optimizer':'local-research',input:declared,inputHash:await inputHash(declared),status:'unknown',error:'Provider outcome is not known'};
    await route.abort('failed');
  });
  await page.route(`**/api/workspaces/${work.id}/computation-runs/*`,async route=>{reconciliations.push(route.request().url());expect(route.request().method()).toBe('GET');await route.fulfill({json:record});});
  await page.route(`**/api/workspaces/${work.id}/computation-policies`,route=>route.fulfill({json:{policies:[],runs:record?[record]:[]}}));
  await page.goto('/');await page.getByRole('button',{name:optimization?'Optimization studio':'Research prototypes',exact:true}).click();
  const editor=page.locator(optimization?'#solver-input':'#research-input'),panel=page.locator('section.optimization').filter({has:editor});
  await panel.locator('.tool-strip').getByRole('button',{name:optimization?'Motif detection':'Rare-disease reanalysis',exact:true}).click();
  const button=panel.getByRole('button',{name:optimization?'Run optimization':'Run research model',exact:true});
  await button.click();
  await expect(panel.getByRole('status').filter({hasText:/Run unknown/})).toBeVisible();
  await expect(button).toBeDisabled();
  expect(submissions).toHaveLength(1);expect(reconciliations).toHaveLength(1);expect(reconciliations[0]).toContain(record.id);
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:'Immersive',exact:true}).click();
  await expect(button).toBeDisabled();await expect(panel).toContainText('Run unknown');expect(submissions).toHaveLength(1);
  const originalId=record.id;
  await page.reload();await page.getByRole('button',{name:optimization?'Optimization studio':'Research prototypes',exact:true}).click();
  await panel.locator('.tool-strip').getByRole('button',{name:optimization?'Motif detection':'Rare-disease reanalysis',exact:true}).click();
  await button.click();
  await expect(panel.getByRole('status').filter({hasText:/Run unknown/})).toBeVisible();await expect(button).toBeDisabled();
  expect(submissions).toHaveLength(1);expect(reconciliations.at(-1)).toContain(originalId);expect(record.id).toBe(originalId);
  // Explicitly inspect newly reconciled terminal status; refresh alone is not a
  // resubmission, and inspecting failure must not invent a scientific output.
  record={...record,status:'failed',error:'Execution definitively rejected',createdAt:Date.now()-1000,updatedAt:Date.now()};
  const history=panel.locator('details').filter({has:page.locator('summary').filter({hasText:/^Durable computation history/})}).first();
  await history.locator('summary').first().click();
  await history.getByRole('button',{name:'Refresh recorded status',exact:true}).click();
  await history.getByRole('button',{name:'Inspect recorded status',exact:true}).click();
  await expect(panel.getByRole('status').filter({hasText:/Run failed/})).toBeVisible();
  await expect(button).toBeEnabled();expect(submissions).toHaveLength(1);
  const current=await(await page.request.get(`/api/workspaces/${work.id}`)).json();expect(current.state.sequence).toBe(work.state.sequence);expect(current.events.filter(e=>e.type==='edit')).toEqual([]);
});
