import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import {verifyProjectArchive} from '../shared/project-archive.js';
import {testAF3ProviderConfiguration} from '../tests/helpers/alphafold-provider-fixture.js';

async function fixture(page,{submissionStatuses=[],activeJob=false}={}){
  const user={guest:false,id:'analysis-user',name:'Analysis tester'};
  const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'construct',start:0,sequence:'ACGT'.repeat(30),source:'Custom',tracks:[]}});
  state.view={...state.view,span:120,center:60,sceneLevel:'sequence',dockOpen:true};
  const work={id:'analysis-document',owner:user.id,name:'Analysis document',state,initial:structuredClone(state),events:[],revision:0,members:[user]};
  const requests=[],errors=[],primerRequests=[],pollRequests=[];page.on('pageerror',error=>{errors.push(error.message);console.log('ANALYSIS_PAGE_ERROR',error.message);});
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname,post=route.request().method()==='POST';let data=work;
    // Policy authorization controls also discover their list on panel mount;
    // that one-shot read is not the workspace's active scientific-job monitor.
    if(!post&&/\/models$|\/alphafold\/jobs(?:\/[^/]+)?$|\/alphafold\/similarity$/.test(path))pollRequests.push(path);
    if(post)requests.push({path,body:route.request().postDataJSON()});
    if(path==='/api/auth/me')data={user};
    else if(path==='/api/organisms')data=[];
    else if(path==='/api/workspaces')data=[work];
    else if(path==='/api/alphafold/config')data={...testAF3ProviderConfiguration('fixture-backend'),cancellationSupported:false,legacyCancellationSupported:false};
    else if(post&&path.endsWith('/alphafold/jobs')){const status=submissionStatuses.shift()||202;if(status!==202){await route.fulfill({status,json:{error:status===503?'Backend unavailable before dispatch':'Ambiguous provider response; reconcile the original job'}});return;}data={id:'fixture-job',status:'queued'};}
    else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};
    else if(activeJob&&path.endsWith('/alphafold/jobs'))data=[{id:'existing-job',status:'running',provider:'fixture'}];
    else if(activeJob&&path.endsWith('/alphafold/jobs/existing-job'))data={id:'existing-job',status:'running',provider:'fixture'};
    else if(path.endsWith('/models')||path.endsWith('/alphafold/jobs')||path.endsWith('/alphafold/similarity')||path==='/api/guides'||path.endsWith('/artifacts'))data=[];
    else if(path==='/api/primers'){primerRequests.push(route.request().postDataJSON());data=[];}
    else if(path==='/api/optimize/motif')data={status:'complete',pattern:route.request().postDataJSON().pattern,hits:[]};
    else if(path.endsWith('/events')){const body=route.request().postDataJSON(),event={...body,revision:++work.revision,userId:user.id,time:Date.now()};work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};}
    await route.fulfill({json:data});
  });
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  return {work,requests,errors,primerRequests,pollRequests};
}

for(const mode of ['Studio','Immersive'])test(`${mode}: stopping monitoring survives panel/layout/reload and never cancels jobs`,async({page})=>{
  await page.clock.install();
  const {pollRequests,requests,errors}=await fixture(page,{activeJob:true});
  const layouts=page.getByRole('group',{name:'Workspace layout'});
  await layouts.getByRole('button',{name:mode,exact:true}).click();
  await page.getByRole('button',{name:'AlphaFold',exact:true}).click();
  const monitor=page.getByRole('group',{name:/^Workspace job monitoring/});
  await expect(monitor).toContainText('current');
  await monitor.getByRole('button',{name:'Stop monitoring',exact:true}).click();
  await expect(monitor).toContainText('Paused by you');
  const count=pollRequests.length;
  await page.clock.fastForward(30000);
  expect(pollRequests).toHaveLength(count);
  await page.getByRole('button',{name:'Close tool panel'}).click();
  await layouts.getByRole('button',{name:mode==='Studio'?'Immersive':'Studio',exact:true}).click();
  await page.getByRole('button',{name:'AlphaFold',exact:true}).click();
  await expect(monitor).toContainText('Paused by you');
  await page.reload();await page.getByRole('button',{name:'AlphaFold',exact:true}).click();
  await expect(monitor).toContainText('Paused by you');
  await page.clock.fastForward(30000);expect(pollRequests).toHaveLength(count);
  await monitor.getByRole('button',{name:'Resume monitoring',exact:true}).click();
  await expect.poll(()=>pollRequests.length).toBeGreaterThan(count);
  await expect(monitor).toContainText('current');
  const resumed=pollRequests.length;
  await page.clock.fastForward(11000);
  await expect.poll(()=>pollRequests.length).toBeGreaterThan(resumed);
  expect(requests.filter(request=>/cancel|\/jobs$|\/train$/.test(request.path))).toEqual([]);
  expect(errors).toEqual([]);
});

test('both layouts export the same coherent recorded workspace without scientific submission',async({page})=>{
  const {work,requests,errors}=await fixture(page);
  for(const layout of ['Studio','Immersive']){
    await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();
    const controls=page.getByRole('button',{name:'Workspace controls',exact:true});
    if(!await page.getByRole('button',{name:'Close workspace controls',exact:true}).isVisible())await controls.first().click();
    const downloading=page.waitForEvent('download');
    await page.locator('.sidebar-bottom').getByRole('button',{name:'Export workspace',exact:true}).click();
    const file=await downloading,bundle=JSON.parse(await fs.readFile(await file.path(),'utf8'));
    expect(await verifyProjectArchive(bundle)).toBe(true);
    expect(bundle.workspace.id).toBe(work.id);
    expect(bundle.archive.sections.sequences.working).toBe(work.state.sequence);
    expect(bundle.archive.replay.executeScientificRequests).toBe(false);
    expect(bundle.archive.sections.externalArtifacts.availabilityChecked).toBe(false);
  }
  expect(requests.filter(r=>/alphafold\/(jobs|similarity)$|\/train$|\/generate$|\/optimize\//.test(r.path))).toEqual([]);
  expect(errors).toEqual([]);
});

test('structure preparation and repeated layout changes submit no scientific jobs; overrides survive closing panel',async({page})=>{
  const {requests,errors}=await fixture(page);
  await page.getByRole('button',{name:'AlphaFold',exact:true}).click();
  await expect(page.locator('#af-accession')).toHaveValue('');
  await expect(page.locator('#af-sequence')).toHaveValue('ACGT'.repeat(30));
  await page.locator('#af-sequence').fill('GATTACA');
  const layouts=page.getByRole('group',{name:'Workspace layout'});
  await layouts.getByRole('button',{name:'Immersive',exact:true}).click();
  await layouts.getByRole('button',{name:'Studio',exact:true}).click();
  await page.getByRole('button',{name:'Close tool panel'}).click();
  await page.getByRole('button',{name:'AlphaFold',exact:true}).click();
  await expect(page.locator('#af-sequence')).toHaveValue('GATTACA');
  await page.reload();await page.getByRole('button',{name:'AlphaFold',exact:true}).click();
  await expect(page.locator('#af-sequence')).toHaveValue('GATTACA');
  await expect(page.locator('[data-tool-draft-state]')).not.toHaveAttribute('data-tool-draft-state','memory-only');
  await expect(page.getByRole('button',{name:'Submit AlphaFold3 job',exact:true})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Find similar proteins',exact:true})).toBeDisabled();
  expect(requests.filter(r=>/alphafold\/(jobs|similarity)$|\/train$|\/generate$/.test(r.path))).toEqual([]);
  expect(errors).toEqual([]);
});

test('linked sequence refresh preserves a user motif override and exports the executed input',async({page})=>{
  const {work,errors}=await fixture(page);
  await page.getByRole('button',{name:'Optimization studio',exact:true}).click();
  await page.getByRole('button',{name:'Motif detection',exact:true}).click();
  const editor=page.locator('#solver-input');
  await expect.poll(async()=>JSON.parse(await editor.inputValue()).sequence).toBe(work.state.sequence);
  const data=JSON.parse(await editor.inputValue());data.pattern='TT';await editor.fill(JSON.stringify(data));
  await page.getByRole('button',{name:'Close tool panel'}).click();
  await page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true}).fill('T'.repeat(120));
  await expect.poll(()=>work.state.sequence).toBe('T'.repeat(120));
  await page.getByRole('button',{name:'Optimization studio',exact:true}).click();
  await expect.poll(async()=>JSON.parse(await editor.inputValue()).sequence).toBe('T'.repeat(120));
  expect(JSON.parse(await editor.inputValue()).pattern).toBe('TT');
  await page.getByRole('button',{name:'Run optimization',exact:true}).click();
  await expect(page.locator('.solver-status')).toBeVisible();
  await editor.fill(JSON.stringify({sequence:'AAAA',pattern:'AA'}));
  const downloaded=page.waitForEvent('download');await page.getByTitle('Export solution', {exact:true}).click();
  const result=JSON.parse(await fs.readFile(await (await downloaded).path(),'utf8'));
  expect(result.input).toMatchObject({sequence:'T'.repeat(120),pattern:'TT'});expect(result.result.pattern).toBe('TT');
  expect(result.manifest.workspaceId).toBe(work.id);expect(errors).toEqual([]);
});

test('primer input uses an off-center selected target rather than the document midpoint',async({page})=>{
  const {primerRequests,errors}=await fixture(page);
  const dna=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
  await dna.focus();await dna.evaluate(node=>node.setSelectionRange(90,100));await dna.press('Shift');
  await expect.poll(()=>dna.evaluate(node=>[node.selectionStart,node.selectionEnd])).toEqual([90,100]);
  await page.getByRole('button',{name:'Optimization studio',exact:true}).click();
  await page.getByRole('button',{name:'Primer design',exact:true}).click();
  await expect.poll(()=>primerRequests.length).toBeGreaterThan(0);
  expect(primerRequests.at(-1).targets).toEqual([{id:'selected-target',start:90,end:100}]);
  expect(errors).toEqual([]);
});

test('known AF3 pre-dispatch rejection renews identity while ambiguous retry retains it',async({page})=>{
  const {requests,errors}=await fixture(page,{submissionStatuses:[503,502,502]});
  await page.getByRole('button',{name:'AlphaFold',exact:true}).click();
  await page.getByRole('checkbox',{name:/I agree to send these sequences/}).check();
  const submit=page.getByRole('button',{name:'Submit AlphaFold3 job',exact:true});
  const submissions=()=>requests.filter(request=>request.path.endsWith('/alphafold/jobs'));
  await submit.click();await expect.poll(()=>submissions().length).toBe(1);await expect(submit).toBeEnabled();
  await submit.click();await expect.poll(()=>submissions().length).toBe(2);await expect(submit).toBeEnabled();
  expect(submissions()[1].body.computation.requestId).not.toBe(submissions()[0].body.computation.requestId);
  await submit.click();await expect.poll(()=>submissions().length).toBe(3);await expect(submit).toBeEnabled();
  expect(submissions()[2].body.computation.requestId).toBe(submissions()[1].body.computation.requestId);
  expect(errors).toEqual([]);
});
