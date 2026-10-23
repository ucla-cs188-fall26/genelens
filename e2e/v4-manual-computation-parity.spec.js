import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {trainingExample} from '../shared/training-example.js';
// Real workspace/auth/history; deterministic training/generation adapters only.
// No GPU/model download/live provider is exercised by this UI parity test.
for(const layout of ['Studio','Immersive'])test(`${layout}: manual training, saved run and generated proposal preserve source until deliberate action`,async({page})=>{
  const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
  let work=await (await page.request.post('/api/workspaces',{data:{name:'Manual compute parity'}})).json();
  const loaded=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'manual',start:0,sequence:'ATGGCTTAA',source:'SIMULATED',tracks:[]}}});expect(loaded.ok()).toBeTruthy();work=(await loaded.json()).workspace;
  await page.addInitScript(({userId,id})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:id}));},{userId:user.id,id:work.id});
  const training=[],generations=[],models=[],errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route(`**/api/workspaces/${work.id}/models`,route=>route.fulfill({json:models}));
  await page.route(`**/api/workspaces/${work.id}/train`,async route=>{expect(route.request().method()).toBe('POST');training.push(route.request().postDataJSON());const model={id:'deterministic-adapter-run',status:'complete',baseModel:'fixture-only',createdAt:Date.now(),device:'fixture-no-compute'};models.push(model);await route.fulfill({status:202,json:model});});
  await page.route(`**/api/workspaces/${work.id}/generate`,async route=>{expect(route.request().method()).toBe('POST');generations.push(route.request().postDataJSON());await route.fulfill({json:{sequence:'ATGGCCTAG',modelId:models[0].id,limitations:'Deterministic adapter output, not biologically validated.'}});});
  await page.goto('/');await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());
  await page.getByRole('button',{name:'Inverse design lab',exact:true}).click();
  const configuration=structuredClone(trainingExample);await page.locator('#training-config').fill(JSON.stringify(configuration));
  expect(training).toHaveLength(0);expect(generations).toHaveLength(0);
  await page.getByRole('checkbox',{name:'Allow creating a training policy for this prepared dataset.',exact:true}).check();await page.getByRole('button',{name:'Start supervised fine-tuning',exact:true}).click();
  await expect.poll(()=>training.length).toBe(1);const {computation,...submitted}=training[0];expect(submitted).toEqual(configuration);expect(computation.requestId).toBeTruthy();
  await expect(page.locator('.training-run')).toContainText('complete');await expect(page.getByRole('combobox',{name:'Trained model',exact:true})).toHaveValue(models[0].id);
  await page.getByRole('textbox',{name:'Desired function',exact:true}).fill('Explicit synthetic desired function');await page.getByRole('button',{name:'Generate DNA',exact:true}).click();
  await expect.poll(()=>generations.length).toBe(1);expect(generations[0].modelId).toBe(models[0].id);expect(generations[0].function).toBe('Explicit synthetic desired function');expect(generations[0].computation.requestId).toBeTruthy();
  await expect(page.locator('.generation-panel .sequence-result')).toHaveText('ATGGCCTAG');
  const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Export proposal and run inputs',exact:true}).click();const artifact=await pending,proposal=JSON.parse(await fs.readFile(await artifact.path(),'utf8'));expect(proposal.sequence).toBe('ATGGCCTAG');expect(proposal.manifest.inputs.modelId).toBe(models[0].id);expect(proposal.manifest.source.sequence).toBe('ATGGCTTAA');expect(proposal.manifest.source.contig).toBe('manual');
  const unchanged=await (await page.request.get(`/api/workspaces/${work.id}`)).json();expect(unchanged.state.sequence).toBe('ATGGCTTAA');expect(unchanged.events.filter(event=>event.type==='edit')).toEqual([]);
  // Reject by leaving the proposal unapplied; switching/reopening must not submit.
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout==='Studio'?'Immersive':'Studio',exact:true}).click();await page.reload();await page.getByRole('button',{name:'Inverse design lab',exact:true}).click();await expect(page.locator('.training-run')).toContainText('complete');
  expect(training).toHaveLength(1);expect(generations).toHaveLength(1);expect((await (await page.request.get(`/api/workspaces/${work.id}`)).json()).state.sequence).toBe('ATGGCTTAA');expect(errors).toEqual([]);
});
