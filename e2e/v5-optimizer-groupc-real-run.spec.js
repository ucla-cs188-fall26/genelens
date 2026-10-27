import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {examples} from '../shared/examples.js';
import {inputHash} from '../shared/analysis-run.js';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';

const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
const cases=[
 {kind:'sequencing',label:'Sequencing strategy',field:'Sequencing budget',update:'Update sequencing budget',value:'9000',change:input=>{input.budget=9000;}},
 {kind:'variant-panel',label:'Variant panel selection',field:'Marker selection cost',update:'Update marker selection cost',value:'3',change:input=>{input.snps[0].cost=3;}},
 {kind:'regulatory',label:'Regulatory intervention',field:'Regulatory time steps',update:'Update regulatory time steps',value:'4',change:input=>{input.steps=4;}},
 {kind:'motif',label:'Motif detection',field:'IUPAC motif pattern',update:'Update iupac motif pattern',value:'ACGT',change:input=>{input.pattern='ACGT';}}
];
function verifyScientificOutput(kind,input,result){
 if(kind==='motif'){
  expect(result.status).toBe('Complete');expect(result.solver).toBe('IUPAC sliding-window scan');expect(result.pattern).toBe('ACGT');
  // ACGT is its own reverse complement. Both-strand source intervals can be
  // checked directly without importing the production scan or an output fixture.
  const expected=[];for(let start=0;start+4<=input.sequence.length;start++)if(input.sequence.slice(start,start+4)==='ACGT')for(const strand of ['+','-'])expected.push({start,end:start+4,strand,sequence:'ACGT'});
  const ordered=values=>values.slice().sort((a,b)=>a.start-b.start||a.strand.localeCompare(b.strand));expect(expected.length).toBeGreaterThan(0);expect(ordered(result.hits)).toEqual(ordered(expected));return;
 }
 expect(result.status).toBe('Optimal');expect(result.feasible).toBe(true);expect(result.optimal).toBe(true);expect(result.solver).toBe('HiGHS LP / MILP');expect(result.model).toContain('Subject To');expect(result.model).toContain('End');expect(result.values).toBeTruthy();
 if(kind==='sequencing'){
  expect(result.selected.length).toBeGreaterThan(0);expect(new Set(result.selected.map(row=>row.id)).size).toBe(result.selected.length);let cost=0,information=0;
  for(const row of result.selected){const person=input.individuals.find(value=>value.id===row.id),depth=input.depths.find(value=>value.depth===row.depth);expect(person).toBeTruthy();expect(depth).toBeTruthy();const expectedCost=person.cost*(depth.costMultiplier??depth.depth),quality=1-Math.exp(-depth.depth/(input.qualityScale??10));
   const expectedInformation=Object.entries(person.variants??{}).reduce((sum,[id,probability])=>sum+(input.weights?.[id]??1)*probability*Math.max(0,quality-(person.existingQuality??0)),0);expect(row.cost).toBeCloseTo(expectedCost,8);expect(row.information).toBeCloseTo(expectedInformation,8);cost+=expectedCost;information+=expectedInformation;
  }
  expect(cost).toBeLessThanOrEqual(input.budget+1e-8);expect(result.totalCost).toBeCloseTo(cost,8);expect(result.objective).toBeCloseTo(information,8);expect(result.sampleCount).toBe(result.selected.length);
  for(const [a,b,relatedness]of input.relatedness??[])if(relatedness>=(input.maxRelatedness??0.9))expect(result.selected.filter(row=>row.id===a||row.id===b).length).toBeLessThanOrEqual(1);
 }else if(kind==='variant-panel'){
  const selected=result.selected;expect(selected.length).toBeGreaterThan(0);expect(new Set(selected.map(row=>row.id)).size).toBe(selected.length);for(const row of selected)expect(input.snps.find(snp=>snp.id===row.id)).toEqual(row);
  for(let a=0;a<input.samples.length;a++)for(let b=a+1;b<input.samples.length;b++)expect(selected.some(row=>row.genotypes[input.samples[a]]!==undefined&&row.genotypes[input.samples[b]]!==undefined&&row.genotypes[input.samples[a]]!==row.genotypes[input.samples[b]])).toBe(true);
  expect(result.objective).toBe(selected.reduce((sum,row)=>sum+(row.cost??1),0));expect(result.objective).toBe(4);expect(result.pairs).toBe(6);
 }else if(kind==='regulatory'){
  expect(result.trajectory).toHaveLength(input.steps+1);for(const node of input.nodes)expect(result.trajectory[0][node.id]).toBe(node.initial??0);
  for(const [id,value]of Object.entries(input.target))expect(result.trajectory[input.steps][id]).toBe(value);
  const controls=new Map();for(const action of result.interventions){const node=input.nodes.find(value=>value.id===action.node);expect(node).toBeTruthy();expect(node.intervenable).not.toBe(false);expect(action.step).toBeGreaterThanOrEqual(1);expect(action.step).toBeLessThanOrEqual(input.steps);expect([0,1]).toContain(action.value);const key=JSON.stringify([action.step,action.node]);expect(controls.has(key)).toBe(false);controls.set(key,action.value);}
  for(let step=1;step<=input.steps;step++)for(const node of input.nodes){const key=JSON.stringify([step,node.id]),incoming=input.edges.filter(edge=>edge.to===node.id).reduce((sum,edge)=>sum+edge.weight*result.trajectory[step-1][edge.from],0);expect(result.trajectory[step][node.id]).toBe(controls.has(key)?controls.get(key):Number(incoming>=node.threshold));}
  expect(result.objective).toBe(result.interventions.reduce((sum,action)=>sum+(input.nodes.find(node=>node.id===action.node).cost??1),0));expect(result.objective).toBe(1);
 }
}
async function downloadText(page,button){const pending=page.waitForEvent('download');await button.click();return readFile(await(await pending).path(),'utf8');}

for(const layout of ['studio','immersive'])for(const mode of cases)test(`${layout}: ${mode.kind} deliberate example runs real solver and preserves original ledger/export`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED real '+mode.kind+' workflow'}}));
 work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'SIMULATED-groupc-real-run',start:100,sequence:'AACCGGTTAACC',source:'SIMULATED',tracks:[]}}}))).workspace;
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout});
 const submissions=[],recordRequests=[],errors=[];let overflow=false,manifestId=null;
 page.on('request',request=>{if(request.method()!=='POST')return;const path=new URL(request.url()).pathname;if(path.startsWith('/api/optimize/')){if(submissions.length>=8||(request.postData()??'').length>65536)overflow=true;else submissions.push({path,body:request.postDataJSON()});}else if(path===`/api/workspaces/${work.id}/events`){const body=request.postDataJSON();if(recordRequests.length>=32)overflow=true;else recordRequests.push({id:body.id,type:body.type,runId:body.payload?.manifest?.id??null});}});
 page.on('pageerror',error=>{if(errors.length>=16)overflow=true;else errors.push(error.message);});
 try{
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await invokeWorkspaceCommand(page,mode.label);
  const panel=page.locator('section.optimization'),editor=panel.locator('#solver-input');await expect(editor).toBeVisible();const beforeExample=await editor.inputValue();
  await panel.getByRole('button',{name:'Replace with example',exact:true}).click();const review=panel.getByRole('region',{name:'Example replacement review',exact:true});await expect(review).toBeVisible();await expect(editor).toHaveValue(beforeExample);expect(submissions).toEqual([]);
  await review.getByRole('button',{name:'Confirm replacement',exact:true}).click();await expect(review).toHaveCount(0);await expect.poll(async()=>JSON.parse(await editor.inputValue())).toEqual(examples[mode.kind]);expect(submissions).toEqual([]);
  const original={...structuredClone(examples[mode.kind]),workflowMarker:{kind:'SIMULATED example workflow',unknownFieldsRetained:['kept',0]}};await editor.fill(JSON.stringify(original,null,2));await expect.poll(async()=>JSON.parse(await editor.inputValue())).toEqual(original);
  const preparation=panel.getByRole('group',{name:'Structured optimizer preparation',exact:true});await preparation.getByRole('textbox',{name:mode.field,exact:true}).fill(mode.value);await expect.poll(async()=>JSON.parse(await editor.inputValue())).toEqual(original);await preparation.getByRole('button',{name:mode.update,exact:true}).click();
  const input=structuredClone(original);mode.change(input);await expect.poll(async()=>JSON.parse(await editor.inputValue())).toEqual(input);expect(submissions).toEqual([]);
  const preparedText=await editor.inputValue();expect(await downloadText(page,panel.getByRole('button',{name:'Export input',exact:true}))).toBe(preparedText);
  if(layout==='immersive'){
   // Immersive hides the quiet footer. Inspect the same live save subscription
   // through its visible command, rather than treating absence as an ACK.
   await invokeWorkspaceCommand(page,'Workspace save and synchronization status');
   const status=page.getByRole('dialog',{name:'Workspace save and synchronization status',exact:true});
   await expect(status.getByLabel('Workspace save status',{exact:true})).toContainText('all changes saved');
   await status.getByRole('button',{name:'Close dialog',exact:true}).click();
   await expect(status).toHaveCount(0);
  }else await expect(page.locator('.save-state')).toContainText('all changes saved');
  const responsePromise=page.waitForResponse(response=>response.request().method()==='POST'&&new URL(response.url()).pathname===`/api/optimize/${mode.kind}`),run=panel.getByRole('button',{name:'Run optimization',exact:true});await expect(run).toBeEnabled();await run.focus();await expect(run).toBeFocused();await run.press('Enter');
  const response=await responsePromise,actual=await json(response);verifyScientificOutput(mode.kind,input,actual);await expect(panel.locator('.solver-status')).toContainText(actual.status);expect(submissions).toHaveLength(1);const {computation,...submitted}=submissions[0].body;expect(submitted).toEqual(input);expect(computation.workspaceId).toBe(work.id);expect(computation.trigger).not.toBe('policy');expect(computation.requestId).toBeTruthy();manifestId=computation.requestId;
  const read=()=>page.request.get(`/api/workspaces/${work.id}`).then(json);await expect.poll(async()=>(await read()).events.filter(event=>event.type==='analysis'&&event.payload.manifest?.id===manifestId).length).toBe(1);
  const recorded=await read(),saved=recorded.events.find(event=>event.type==='analysis'&&event.payload.manifest?.id===manifestId);expect(saved.payload.kind).toBe(mode.kind);expect(saved.payload.input).toEqual(input);expect(saved.payload.result).toEqual(actual);expect(saved.payload.manifest.inputs).toEqual(input);expect(saved.payload.manifest.inputHash).toBe(await inputHash(input));expect(saved.payload.manifest.scope).toBe('scenario');expect(saved.payload.manifest.source).toBeNull();
  const ledger=await json(await page.request.get(`/api/workspaces/${work.id}/computation-runs/${manifestId}`));expect(ledger.status).toBe('completed');expect(ledger.userId).toBe(user.id);expect(ledger.input).toEqual({kind:mode.kind,input});expect(ledger.inputHash).toBe(await inputHash({kind:mode.kind,input}));expect(ledger.output).toEqual(actual);
  const fullSummary=panel.locator('summary').filter({hasText:/^Full result and solver model$/});await fullSummary.click();const full=fullSummary.locator('..');await expect(full.locator('pre')).toBeVisible();expect(JSON.parse(await full.locator('pre').textContent())).toEqual(actual);
  await editor.fill(JSON.stringify({...input,unsubmittedNextDraft:true},null,2));const exported=JSON.parse(await downloadText(page,panel.getByRole('button',{name:'Export solution',exact:true})));expect(exported.kind).toBe(mode.kind);expect(exported.input).toEqual(input);expect(exported.result).toEqual(actual);expect(exported.manifest.id).toBe(manifestId);expect(exported.manifest.workspaceId).toBe(work.id);expect(exported.manifest.status).toBe('completed');expect(exported.manifest.inputHash).toBe(await inputHash(input));expect(exported.manifest.application).toEqual(actual.executionApplication);
  const final=await read();for(const key of ['sequence','reference','sequenceRevision','annotations'])expect(final.state[key]).toEqual(work.state[key]);expect(final.events.filter(event=>event.type==='analysis')).toHaveLength(1);expect(final.events.filter(event=>event.type==='edit'||event.type==='annotation')).toEqual([]);expect(submissions).toHaveLength(1);expect(new Set(recordRequests.filter(event=>event.type==='analysis').map(event=>event.id)).size).toBe(1);expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{await testInfo.attach('bounded-real-groupc-run-observations',{body:JSON.stringify({layout,kind:mode.kind,workspaceId:work.id,manifestId,submissions:submissions.map(value=>({path:value.path,requestId:value.body.computation?.requestId??null})),recordRequests,errors,overflow}),contentType:'application/json'});}
});
