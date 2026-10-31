import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {inputHash} from '../shared/analysis-run.js';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';

const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
const cases=[{name:'structured sample dosage and missing calls',samples:['A','B'],genotypes:{A:0},feasible:true,pairs:1}];

// Real HiGHS jobs with explicitly supplied synthetic genotypes. These cases
// establish optimization semantics and original artifacts, not clinical utility.
for(const layout of ['studio','immersive'])for(const scenario of cases)test(`${layout}: variant panel ${scenario.name}`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED pair-distinguishing model'}}));
 work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'SIMULATED-marker-panel',start:100,sequence:'AACCGGTTAACC',source:'SIMULATED',tracks:[]}}}))).workspace;
 await page.addInitScript(({actor,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));
  localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));
 },{actor:user.id,id:work.id,layout});
 const submissions=[],errors=[];page.on('pageerror',error=>errors.push(error.message));
 page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.startsWith('/api/optimize/'))submissions.push({path:new URL(request.url()).pathname,body:request.postDataJSON()});});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);
 const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');const originalCanvas=await canvas.elementHandle();
 try{
  await invokeWorkspaceCommand(page,'Variant panel selection');const panel=page.locator('section.optimization').filter({has:page.locator('#solver-input')}),editor=panel.locator('#solver-input');
  const input={samples:scenario.samples,snps:[{id:'SIMULATED-marker',cost:7,genotypes:scenario.genotypes,unknown:{retained:[17,false]}}],targets:[],linkageConflicts:[],provenance:'SIMULATED supplied genotypes; no inference from workspace DNA or validated diagnostic marker claim'};
  await panel.locator('.inline-actions input[type=file]').setInputFiles({name:'simulated-marker-obligations.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(input))});
  await expect.poll(async()=>JSON.parse(await editor.inputValue())).toEqual(input);expect(submissions).toEqual([]);await expectWorkspaceSaved(page,layout);
  const beforeEdit=await json(await page.request.get(`/api/workspaces/${work.id}`));
  await panel.getByRole('combobox',{name:'Genotype sample',exact:true}).selectOption('1');
  const dosage=panel.getByRole('textbox',{name:'Sample allele dosage',exact:true}),cost=panel.getByRole('textbox',{name:'Marker selection cost',exact:true});
  await cost.fill('-');await dosage.fill('0');await panel.getByRole('button',{name:'Update sample allele dosage',exact:true}).click();
  await expect.poll(async()=>JSON.parse(await editor.inputValue()).snps[0].genotypes).toEqual({A:0,B:0});await expect(cost).toHaveValue('-');
  await panel.getByRole('button',{name:'Mark sample call missing',exact:true}).click();await expect.poll(async()=>JSON.parse(await editor.inputValue()).snps[0].genotypes).toEqual({A:0});await expect(cost).toHaveValue('-');await expect(dosage).toHaveValue('');
  await dosage.fill('1');await dosage.press('Enter');input.snps[0].genotypes.B=1;await expect.poll(async()=>JSON.parse(await editor.inputValue())).toEqual(input);await expect(cost).toHaveValue('-');await cost.press('Escape');await expect(cost).toHaveValue('7');
  const afterEdit=await json(await page.request.get(`/api/workspaces/${work.id}`));expect(afterEdit.state).toEqual(beforeEdit.state);expect(afterEdit.events).toEqual(beforeEdit.events);expect(afterEdit.revision).toBe(beforeEdit.revision);expect(submissions).toEqual([]);expect(await canvas.evaluate((node,original)=>node===original&&node.isConnected,originalCanvas)).toBe(true);
  await dosage.scrollIntoViewIfNeeded();await testInfo.attach('structured-sample-calls',{body:await page.screenshot({path:testInfo.outputPath('structured-sample-calls.png')}),contentType:'image/png'});
  const response=page.waitForResponse(value=>value.request().method()==='POST'&&new URL(value.url()).pathname==='/api/optimize/variant-panel');
  await panel.getByRole('button',{name:'Run optimization',exact:true}).click();const result=await json(await response);
  expect(result.solver).toBe('HiGHS LP / MILP');expect(result.status).toBe(scenario.feasible?'Optimal':'Infeasible');expect(result.feasible).toBe(scenario.feasible);expect(result.optimal).toBe(scenario.feasible);expect(result.selected).toEqual([input.snps[0]]);expect(result.pairs).toBe(scenario.pairs);
  expect(result.objective).toBe(7);
  await expect(panel).toContainText('SIMULATED-marker');
  await expect(panel.getByText(scenario.feasible?'No feasible selection.':'Feasible solution: no candidates selected.',{exact:true})).toHaveCount(0);
  await panel.locator('.result-metric').scrollIntoViewIfNeeded();
  await expect(panel.locator('.result-metric strong')).toHaveText('7.0000');
  await page.screenshot({path:testInfo.outputPath('actual-marker-objective.png')});
  expect(submissions).toHaveLength(1);const {computation,...submitted}=submissions[0].body;expect(submitted).toEqual(input);expect(computation.workspaceId).toBe(work.id);
  await editor.fill(JSON.stringify({...input,unsubmittedNextDraft:true}));
  const downloading=page.waitForEvent('download');await panel.getByRole('button',{name:'Export solution',exact:true}).click();const artifact=JSON.parse(await readFile(await(await downloading).path(),'utf8'));
  expect(artifact.kind).toBe('variant-panel');expect(artifact.input).toEqual(input);expect(artifact.result).toEqual(result);expect(artifact.manifest.id).toBe(computation.requestId);expect(artifact.manifest.inputs).toEqual(input);expect(artifact.manifest.inputHash).toBe(await inputHash(input));expect(artifact.manifest.scope).toBe('scenario');expect(artifact.manifest.source).toBeNull();
  const read=()=>page.request.get(`/api/workspaces/${work.id}`).then(json);await expect.poll(async()=>(await read()).events.filter(event=>event.type==='analysis'&&event.payload.manifest?.id===computation.requestId).length).toBe(1);
  const ledger=await json(await page.request.get(`/api/workspaces/${work.id}/computation-runs/${computation.requestId}`));expect(ledger.status).toBe('completed');expect(ledger.userId).toBe(user.id);expect(ledger.input).toEqual({kind:'variant-panel',input});expect(ledger.inputHash).toBe(await inputHash({kind:'variant-panel',input}));expect(ledger.output).toEqual(result);
  const final=await read();for(const key of ['sequence','reference','sequenceRevision','annotations','tracks'])expect(final.state[key]).toEqual(work.state[key]);expect(final.events.filter(event=>['edit','annotation','research'].includes(event.type))).toEqual([]);expect(submissions).toHaveLength(1);expect(errors).toEqual([]);expect(await canvas.evaluate((node,original)=>node===original&&node.isConnected,originalCanvas)).toBe(true);
  await testInfo.attach('real-structured-marker-result',{body:JSON.stringify({layout,scenario:scenario.name,declaredSynthetic:true,feasible:result.feasible,pairs:result.pairs,selected:result.selected,solverJobs:submissions.length,workspaceId:work.id}),contentType:'application/json'});
 }finally{await originalCanvas.dispose();}
});
