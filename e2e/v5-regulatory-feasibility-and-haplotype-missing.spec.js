import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {inputHash} from '../shared/analysis-run.js';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
const cases=[
 {kind:'haplotype',label:'Haplotype assembly',name:'duplicate and missing calls retain occurrence weights',input:{loci:2,ploidy:2,reads:['00','01','11','00','--'],weights:[7,null,5,11,null,99]},feasible:true},
 ...[true,false].map(intervenable=>({kind:'regulatory',label:'Regulatory intervention',name:intervenable?'a supplied intervention reaches the target':'a forbidden intervention leaves the target infeasible',input:{nodes:[{id:'A',initial:0,threshold:1,cost:7,intervenable}],edges:[],steps:1,target:{A:1}},feasible:intervenable})),
];

for(const layout of ['studio','immersive'])for(const scenario of cases)test(`${layout}: actual ${scenario.kind} ${scenario.name}`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED declared model edge state'}}));
 work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'SIMULATED-model-edge',start:100,sequence:'AACCGGTTAACC',source:'SIMULATED',tracks:[]}}}))).workspace;
 await page.addInitScript(({actor,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));
  localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
 },{actor:user.id,id:work.id,layout});
 const jobs=[],errors=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.startsWith('/api/optimize/'))jobs.push({path:new URL(request.url()).pathname,body:request.postDataJSON()});});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');const original=await canvas.elementHandle();
 try{
  await invokeWorkspaceCommand(page,scenario.label);const panel=page.locator('section.optimization').filter({has:page.locator('#solver-input')}),editor=panel.locator('#solver-input');
  const input={...structuredClone(scenario.input),provenance:'SIMULATED supplied mathematical model, not measured expression or phasing inferred from workspace DNA',unknown:{retained:[17,false]}};
  await panel.locator('.inline-actions input[type=file]').setInputFiles({name:'supplied-model-edge.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(input))});await expect.poll(async()=>JSON.parse(await editor.inputValue())).toEqual(input);expect(jobs).toEqual([]);await expectWorkspaceSaved(page,layout);
  const response=page.waitForResponse(value=>value.request().method()==='POST'&&new URL(value.url()).pathname==='/api/optimize/'+scenario.kind);await panel.getByRole('button',{name:'Run optimization',exact:true}).click();const result=await json(await response);
  expect(result.solver).toBe('HiGHS LP / MILP');expect(result.status).toBe(scenario.feasible?'Optimal':'Infeasible');expect(result.feasible).toBe(scenario.feasible);expect(result.optimal).toBe(scenario.feasible);
  if(scenario.kind==='haplotype'){
   expect(result.haplotypes.slice().sort()).toEqual(['00','11']);expect(result.assignment).toHaveLength(input.reads.length);
   const mismatches=input.reads.map((read,index)=>{expect([0,1]).toContain(result.assignment[index]);const hap=result.haplotypes[result.assignment[index]];return [...read].filter((allele,locus)=>allele!=='-'&&allele!==hap[locus]).length;});
   expect(mismatches).toEqual([0,1,0,0,0]);expect(mismatches.reduce((sum,count,index)=>sum+count*(input.weights[index]??1),0)).toBe(1);expect(result.objective).toBe(1);
  }else if(scenario.feasible){expect(result.objective).toBe(7);expect(result.trajectory).toEqual([{A:0},{A:1}]);expect(result.interventions).toEqual([{step:1,node:'A',value:1}]);}
  else{expect(result.trajectory).toEqual([]);expect(result.interventions).toEqual([]);await expect(panel.locator('.solver-status')).toHaveClass(/bad/);}
  await panel.locator('.result-metric').scrollIntoViewIfNeeded();await expect(panel.locator('.result-metric strong')).toHaveText(scenario.feasible?result.objective.toFixed(4):'Unavailable');
  await page.screenshot({path:testInfo.outputPath('actual-model-result.png')});
  await expect(panel.locator('.solver-status')).toContainText(result.status);const summary=panel.locator('summary').filter({hasText:/^Full result and solver model$/});await summary.click();expect(JSON.parse(await summary.locator('..').locator('pre').textContent())).toEqual(result);
  expect(jobs).toHaveLength(1);const {computation,...submitted}=jobs[0].body;expect(submitted).toEqual(input);expect(computation.workspaceId).toBe(work.id);
  await editor.fill(JSON.stringify({...input,unsubmittedNextDraft:true}));const downloading=page.waitForEvent('download');await panel.getByRole('button',{name:'Export solution',exact:true}).click();const artifact=JSON.parse(await readFile(await(await downloading).path(),'utf8'));
  expect(artifact.kind).toBe(scenario.kind);expect(artifact.input).toEqual(input);expect(artifact.result).toEqual(result);expect(artifact.manifest.id).toBe(computation.requestId);expect(artifact.manifest.inputs).toEqual(input);expect(artifact.manifest.inputHash).toBe(await inputHash(input));expect(artifact.manifest.scope).toBe('scenario');expect(artifact.manifest.source).toBeNull();
  const read=()=>page.request.get(`/api/workspaces/${work.id}`).then(json);await expect.poll(async()=>(await read()).events.filter(event=>event.type==='analysis'&&event.payload.manifest?.id===computation.requestId).length).toBe(1);
  const ledger=await json(await page.request.get(`/api/workspaces/${work.id}/computation-runs/${computation.requestId}`));expect(ledger.status).toBe('completed');expect(ledger.userId).toBe(user.id);expect(ledger.input).toEqual({kind:scenario.kind,input});expect(ledger.output).toEqual(result);
  const final=await read();for(const key of ['sequence','reference','sequenceRevision','annotations','tracks'])expect(final.state[key]).toEqual(work.state[key]);expect(final.events.filter(event=>['edit','annotation','research'].includes(event.type))).toEqual([]);expect(jobs).toHaveLength(1);expect(errors).toEqual([]);expect(await canvas.evaluate((node,old)=>node===old&&node.isConnected,original)).toBe(true);
  await testInfo.attach('actual-model-edge-state',{body:JSON.stringify({layout,kind:scenario.kind,case:scenario.name,declaredSynthetic:true,solverJobs:jobs.length,feasible:result.feasible,workspaceId:work.id}),contentType:'application/json'});
 }finally{await original.dispose();}
});
