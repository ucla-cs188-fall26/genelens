import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {researchExamples} from '../shared/research-examples.js';

// Only the scientific research POST is mocked: this tests disclosure of declared
// outcomes, not Python execution, solver correctness, feasibility or optimality.
// Authentication, workspace, immutable run recording and downloads are real.
for(const layout of ['Studio','Immersive'])test(`${layout}: completed research distinguishes solver failures and feasible limited incumbents`,async({page})=>{
  const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();
  const created=await page.request.post('/api/workspaces',{data:{name:`Research outcome disclosures ${layout}`}});expect(created.ok()).toBeTruthy();
  const work=await created.json(),read=async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json();
  const loaded=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'research-outcomes',start:0,sequence:'ATGGCTTAA',source:'SIMULATED',tracks:[]}}});expect(loaded.ok(),await loaded.text()).toBeTruthy();
  await page.addInitScript(()=>localStorage.setItem('biolens:hints-dismissed','1'));
  const requests=[],errors=[];page.on('pageerror',error=>errors.push(error.message));
  const outcomes=[
    {status:'completed',method:'Explicit mocked outcome: no feasible solution',data_source:'Synthetic UI disclosure fixture',metrics:{solver_failures:2,expected_benefit:0},monthly:[{month:1,expected_benefit:0,selected:0,solver_status:'maxTimeLimit',feasible:false,gap:null},{month:2,expected_benefit:0,selected:0,solver_status:'infeasible',feasible:false,gap:null}]},
    {status:'completed',method:'Explicit mocked outcome: feasible incumbent',data_source:'Synthetic UI disclosure fixture',metrics:{solver_failures:0,expected_benefit:3},monthly:[{month:1,expected_benefit:3,selected:1,solver_status:'maxTimeLimit',feasible:true,gap:0.25}]},
  ];
  await page.route(`**/api/workspaces/${work.id}/research/rare`,async route=>{
    expect(route.request().method()).toBe('POST');requests.push(route.request().postDataJSON());
    expect(requests.length,'Only two explicit manual runs are authorized by this fixture').toBeLessThanOrEqual(2);
    await route.fulfill({json:outcomes[requests.length-1]});
  });
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();
  await page.getByRole('button',{name:'Research prototypes',exact:true}).click();
  const editor=page.locator('#research-input'),panel=page.locator('section.optimization').filter({has:editor});
  await panel.locator('.tool-strip').getByRole('button',{name:'Rare-disease reanalysis',exact:true}).click();
  for(let index=0;index<outcomes.length;index++){
    const input=structuredClone(researchExamples.rare);input.policy='static_milp';Object.assign(input.config,{cases:8,months:2,capacity:2,seed:710+index});
    await editor.fill(JSON.stringify(input));expect(requests).toHaveLength(index);
    await panel.getByRole('button',{name:'Run research model',exact:true}).click();
    const headline=panel.locator('.solver-status strong');
    await expect(headline).toHaveText(index===0?'Simulation completed with solver failures':'Simulation completed with limited solver solutions');
    await expect(headline).not.toHaveText(/^(Complete|completed|optimal)$/i);
    const warning=panel.getByRole('alert');
    await expect(warning).toContainText(index===0?'not evidence that the optimum is zero':'not proven optimal');
    await expect(warning).toContainText(index===0?'2 reported month(s)':'1 displayed month(s)');
    const monthly=panel.locator('details').filter({has:page.locator('summary').filter({hasText:/^monthly$/})});
    if(!await monthly.evaluate(node=>node.open))await monthly.locator('summary').click();
    await expect(monthly.locator('pre')).toBeVisible();
    expect(JSON.parse(await monthly.locator('pre').textContent())).toEqual(outcomes[index].monthly);
    await expect(monthly).toContainText('maxTimeLimit');await expect(monthly).toContainText(index===0?'"gap": null':'"gap": 0.25');
    await expect.poll(async()=>(await read()).events.filter(event=>event.type==='research').length).toBe(index+1);
    const recorded=(await read()).events.filter(event=>event.type==='research').at(-1);
    expect(requests[index].input).toEqual(input);expect(recorded.payload.input).toEqual(input);expect(recorded.payload.result).toEqual(outcomes[index]);
    expect(recorded.payload.manifest).toMatchObject({workspaceId:work.id,status:'completed',inputs:input,output:outcomes[index]});
    const downloading=page.waitForEvent('download');await panel.getByRole('button',{name:'Export research result',exact:true}).click();
    const download=await downloading,bundle=JSON.parse(await fs.readFile(await download.path(),'utf8'));
    expect(bundle.result).toEqual(outcomes[index]);expect(bundle.manifest.id).toBe(recorded.payload.manifest.id);
  }
  expect(requests).toHaveLength(2);const after=await read();expect(after.state.sequence).toBe('ATGGCTTAA');expect(after.events.filter(event=>event.type==='edit')).toEqual([]);expect(errors).toEqual([]);
});
