import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {inputHash} from '../shared/analysis-run.js';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';

const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
const cases=[{name:'explicit final target membership'}];

// Real HiGHS jobs with explicitly supplied synthetic threshold networks. These cases
// establish optimization semantics and original artifacts, not clinical utility.
for(const layout of ['studio','immersive'])for(const scenario of cases)test(`${layout}: regulatory ${scenario.name}`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED final-time requirement'}}));
 work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'SIMULATED-threshold-network',start:100,sequence:'AACCGGTTAACC',source:'SIMULATED',tracks:[]}}}))).workspace;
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
  await invokeWorkspaceCommand(page,'Regulatory intervention');const panel=page.locator('section.optimization').filter({has:page.locator('#solver-input')}),editor=panel.locator('#solver-input');
  const input={nodes:[{id:'SIMULATED-node',initial:0,threshold:1,cost:7,intervenable:true,unknown:{retained:[17,false]}}],edges:[],steps:1,target:{},provenance:'SIMULATED synchronous threshold network; no inferred regulation, measured expression or biological efficacy claim'};
  await panel.locator('.inline-actions input[type=file]').setInputFiles({name:'simulated-final-targets.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(input))});
  await expect.poll(async()=>JSON.parse(await editor.inputValue())).toEqual(input);expect(submissions).toEqual([]);await expectWorkspaceSaved(page,layout);
  const beforeEdit=await json(await page.request.get(`/api/workspaces/${work.id}`));
  const node=panel.getByRole('combobox',{name:'Final target node',exact:true}),state=panel.getByRole('combobox',{name:'New required final state',exact:true}),cost=panel.getByRole('textbox',{name:'Node intervention cost',exact:true}),add=panel.getByRole('button',{name:'Add final-state requirement',exact:true});
  await expect(node).toHaveValue('');await expect(state).toHaveValue('');await expect(add).toBeDisabled();
  await cost.fill('-');await node.selectOption('0');await state.selectOption('0');await add.click();await expect.poll(async()=>JSON.parse(await editor.inputValue()).target).toEqual({'SIMULATED-node':0});await expect(cost).toHaveValue('-');
  await panel.getByRole('button',{name:'Remove selected final-state requirement',exact:true}).click();await expect.poll(async()=>JSON.parse(await editor.inputValue()).target).toEqual({});await expect(cost).toHaveValue('-');
  await state.selectOption('1');await add.click();input.target['SIMULATED-node']=1;await expect.poll(async()=>JSON.parse(await editor.inputValue())).toEqual(input);await expect(cost).toHaveValue('-');await cost.press('Escape');await expect(cost).toHaveValue('7');
  const afterEdit=await json(await page.request.get(`/api/workspaces/${work.id}`));expect(afterEdit.state).toEqual(beforeEdit.state);expect(afterEdit.events).toEqual(beforeEdit.events);expect(afterEdit.revision).toBe(beforeEdit.revision);expect(submissions).toEqual([]);expect(await canvas.evaluate((node,original)=>node===original&&node.isConnected,originalCanvas)).toBe(true);
  await node.scrollIntoViewIfNeeded();await testInfo.attach('structured-final-targets',{body:await page.screenshot({path:testInfo.outputPath('structured-final-targets.png')}),contentType:'image/png'});
  const response=page.waitForResponse(value=>value.request().method()==='POST'&&new URL(value.url()).pathname==='/api/optimize/regulatory');
  await panel.getByRole('button',{name:'Run optimization',exact:true}).click();const result=await json(await response);
  expect(result.solver).toBe('HiGHS LP / MILP');expect(result.status).toBe('Optimal');expect(result.feasible).toBe(true);expect(result.optimal).toBe(true);expect(result.objective).toBe(7);
  expect(result.trajectory).toEqual([{'SIMULATED-node':0},{'SIMULATED-node':1}]);expect(result.interventions).toEqual([{step:1,node:'SIMULATED-node',value:1}]);
  await panel.locator('.result-metric').scrollIntoViewIfNeeded();
  await expect(panel.locator('.result-metric strong')).toHaveText('7.0000');
  await page.screenshot({path:testInfo.outputPath('actual-final-target-objective.png')});
  expect(submissions).toHaveLength(1);const {computation,...submitted}=submissions[0].body;expect(submitted).toEqual(input);expect(computation.workspaceId).toBe(work.id);
  await editor.fill(JSON.stringify({...input,unsubmittedNextDraft:true}));
  const downloading=page.waitForEvent('download');await panel.getByRole('button',{name:'Export solution',exact:true}).click();const artifact=JSON.parse(await readFile(await(await downloading).path(),'utf8'));
  expect(artifact.kind).toBe('regulatory');expect(artifact.input).toEqual(input);expect(artifact.result).toEqual(result);expect(artifact.manifest.id).toBe(computation.requestId);expect(artifact.manifest.inputs).toEqual(input);expect(artifact.manifest.inputHash).toBe(await inputHash(input));expect(artifact.manifest.scope).toBe('scenario');expect(artifact.manifest.source).toBeNull();
  const read=()=>page.request.get(`/api/workspaces/${work.id}`).then(json);await expect.poll(async()=>(await read()).events.filter(event=>event.type==='analysis'&&event.payload.manifest?.id===computation.requestId).length).toBe(1);
  const ledger=await json(await page.request.get(`/api/workspaces/${work.id}/computation-runs/${computation.requestId}`));expect(ledger.status).toBe('completed');expect(ledger.userId).toBe(user.id);expect(ledger.input).toEqual({kind:'regulatory',input});expect(ledger.inputHash).toBe(await inputHash({kind:'regulatory',input}));expect(ledger.output).toEqual(result);
  const final=await read();for(const key of ['sequence','reference','sequenceRevision','annotations','tracks'])expect(final.state[key]).toEqual(work.state[key]);expect(final.events.filter(event=>['edit','annotation','research'].includes(event.type))).toEqual([]);expect(submissions).toHaveLength(1);expect(errors).toEqual([]);expect(await canvas.evaluate((node,original)=>node===original&&node.isConnected,originalCanvas)).toBe(true);
  await testInfo.attach('real-structured-final-target-result',{body:JSON.stringify({layout,scenario:scenario.name,declaredSynthetic:true,feasible:result.feasible,objective:result.objective,trajectory:result.trajectory,interventions:result.interventions,solverJobs:submissions.length,workspaceId:work.id}),contentType:'application/json'});
 }finally{await originalCanvas.dispose();}
});
