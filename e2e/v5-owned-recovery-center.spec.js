import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {createRecoveryEntry,updateRecovery} from '../shared/recovery-journal.js';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {inspectOriginalRecoveryControls} from './helpers/recovery-center.js';
import {researchProjects} from '../shared/research-examples.js';

const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
async function fixture(page,layout){
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED owned recovery '+layout}}));
 for(const [type,payload] of [['load',{genome:'custom',chrom:'SIMULATED-recovery',start:1000,sequence:'ACGT'.repeat(40),source:'SIMULATED',tracks:[]}],['view',{center:1080,span:180,sceneLevel:'sequence',camera:null}]]){
  const result=await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}));work=result.workspace;
 }
 await page.addInitScript(({actor,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{actor:user.id,id:work.id,layout});
 const writes=[],errors=[];let overflow=false;
 page.on('request',request=>{if(request.method()!=='POST'||!new URL(request.url()).pathname.startsWith(`/api/workspaces/${work.id}/`))return;if(writes.length>=32){overflow=true;return;}const raw=request.postData()||'';if(raw.length>4096){overflow=true;return;}writes.push({path:new URL(request.url()).pathname,body:request.postDataJSON()});});
 page.on('pageerror',error=>{if(errors.length>=16)overflow=true;else errors.push(error.message);});
 return {user,work,writes,errors,overflow:()=>overflow,read:()=>page.request.get(`/api/workspaces/${work.id}`).then(json),open:async()=>{await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');}};
}
async function numericForm(page){
 const details=page.locator('.annotation-help details').filter({has:page.locator('summary').filter({hasText:/^Create sketch without dragging$/})});
 if(!await details.evaluate(node=>node.open))await details.locator('summary').click();
 return details.getByRole('form',{name:'Numeric locus sketch',exact:true});
}
for(const layout of ['studio','immersive']){
 for(const task of [
  {command:'New structure prediction',field:'#af-sequence',label:'AF3 prediction · Sequence',value:'ACGT original unfinished'},
  {command:'Use pretrained model',field:'#pretrained-prompt',label:'Pretrained model · Prompt',value:'Original private prompt'},
  {command:'Train model',field:'#training-config',label:'Train model · Dataset and configuration',value:'{"unknown":9007199254740993,'},
  {command:'Generate candidate',role:'Desired function',label:'Generate candidate · Desired function',value:'Original desired function'},
 ])test(`${layout}: ${task.command} original local field recovers without computation or consent`,async({page},testInfo)=>{
  const f=await fixture(page,layout),submissions=[];let overflow=false;page.on('request',request=>{const path=new URL(request.url()).pathname;if(request.method()==='POST'&&(path.includes('/alphafold/')||path.includes('/protein-search')||/\/(?:train|generate|pretrained-generate)$/.test(path))){if(submissions.length===8)overflow=true;else submissions.push(path);}});
  const field=()=>task.field?page.locator(task.field):page.getByRole('textbox',{name:task.role,exact:true});
  try{
   await f.open();await invokeWorkspaceCommand(page,task.command);await expect(field()).toBeVisible();await field().fill(task.value);
   await page.locator('.recovery-attention-badge').getByRole('button',{name:'Retained recovery data',exact:true}).click();let dialog=page.getByRole('dialog',{name:'Recovery & conflicts',exact:true}),groups=dialog.getByRole('region',{name:'Recovery center groups',exact:true});await groups.getByRole('button',{name:'Retained drafts: 1',exact:true}).click();let row=groups.locator('article').filter({has:page.getByRole('heading',{name:task.label,exact:true})});await expect(row).toContainText('User-prepared input');
   const pending=page.waitForEvent('download');await row.getByRole('button',{name:'Export original tool input wrapper',exact:true}).click();const original=await readFile(await(await pending).path(),'utf8');expect(JSON.parse(original).value).toBe(task.value);
   await row.getByRole('button',{name:'Open retained tool input',exact:true}).click();await expect(dialog).toHaveCount(0);await expect(field()).toHaveValue(task.value);
   await page.reload();await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await page.locator('.recovery-attention-badge').getByRole('button',{name:'Retained recovery data',exact:true}).click();dialog=page.getByRole('dialog',{name:'Recovery & conflicts',exact:true});groups=dialog.getByRole('region',{name:'Recovery center groups',exact:true});await groups.getByRole('button',{name:'Retained drafts: 1',exact:true}).click();row=groups.locator('article').filter({has:page.getByRole('heading',{name:task.label,exact:true})});await row.getByRole('button',{name:'Open retained tool input',exact:true}).click();await expect(field()).toHaveValue(task.value);
   expect(submissions).toEqual([]);expect(overflow).toBe(false);const saved=await f.read();expect(saved.state.sequence).toBe(f.work.state.sequence);expect(saved.state.reference).toEqual(f.work.state.reference);expect(saved.events.filter(event=>['analysis','research','annotation','edit'].includes(event.type))).toEqual([]);expect(f.errors).toEqual([]);expect(f.overflow()).toBe(false);
  }finally{await testInfo.attach('provider-model-original-field-recovery',{body:JSON.stringify({layout,task:task.command,workspace:f.work.id,submissions,writes:f.writes,errors:f.errors,overflow:overflow||f.overflow()}),contentType:'application/json'});}
 });
 test(`${layout}: AF3 seed retains original legacy text, requires whole-number commit and reloads exact committed value`,async({page},testInfo)=>{
  const f=await fixture(page,layout),key='biolens:tool-draft:v2:'+JSON.stringify([f.user.id,f.work.id,'alphafold','seed']),original='{ "version":2,"value":"007","updatedAt":1,"future":9007199254740993,"duplicate":1,"duplicate":2 }';await page.addInitScript(({key,original})=>{if(localStorage.getItem(key)===null)localStorage.setItem(key,original);},{key,original});
  try{
   await f.open();await invokeWorkspaceCommand(page,'New structure prediction');let seed=page.getByRole('textbox',{name:'Random seed',exact:true}),exportButton=page.getByRole('button',{name:'Export AlphaFold3 JSON',exact:true});await expect(seed).toHaveValue('007');expect(await page.evaluate(key=>localStorage.getItem(key),key)).toBe(original);
   await seed.fill('');await seed.press('Enter');await expect(exportButton).toBeDisabled();expect(await page.evaluate(key=>localStorage.getItem(key),key)).toBe(original);await seed.fill('1.5');await seed.press('Enter');await expect(seed).toHaveAttribute('aria-invalid','true');expect(await page.evaluate(key=>localStorage.getItem(key),key)).toBe(original);
   await seed.fill('9');await expect(exportButton).toBeDisabled();await seed.press('Enter');await expect(exportButton).toBeEnabled();const stored=await page.evaluate(key=>localStorage.getItem(key),key);expect(JSON.parse(stored).value).toBe(9);expect(stored).toContain('"future":9007199254740993,"duplicate":1,"duplicate":2');const pending=page.waitForEvent('download');await exportButton.click();expect(JSON.parse(await readFile(await(await pending).path(),'utf8')).modelSeeds).toEqual([9]);
   await page.reload();await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await invokeWorkspaceCommand(page,'New structure prediction');seed=page.getByRole('textbox',{name:'Random seed',exact:true});await expect(seed).toHaveValue('9');const saved=await f.read();expect(saved.state.sequence).toBe(f.work.state.sequence);expect(saved.events.filter(event=>['annotation','edit','analysis'].includes(event.type))).toEqual([]);expect(f.errors).toEqual([]);expect(f.overflow()).toBe(false);
  }finally{await testInfo.attach('af3-original-seed-recovery',{body:JSON.stringify({layout,workspace:f.work.id,writes:f.writes,errors:f.errors,overflow:f.overflow()}),contentType:'application/json'});}
 });
 for(const [kind,label]of researchProjects)test(`${layout}: ${kind} original Research input recovers through its exact family command`,async({page},testInfo)=>{
  const f=await fixture(page,layout),raw='{"config":{"seed":7},"unknown":9007199254740993,"duplicate":1,"duplicate":2,',key='biolens:tool-draft:v2:'+JSON.stringify([f.user.id,f.work.id,'research:tool:'+kind,'input']),submissions=[];let overflow=false;
  page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.includes('/research/')){if(submissions.length===8)overflow=true;else submissions.push(new URL(request.url()).pathname);}});
  try{
   await f.open();await invokeWorkspaceCommand(page,label);await expect(page.locator('#research-input')).toBeVisible();await page.locator('#research-input').fill(raw);
   await page.locator('.recovery-attention-badge').getByRole('button',{name:'Retained recovery data',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Recovery & conflicts',exact:true}),groups=dialog.getByRole('region',{name:'Recovery center groups',exact:true});await groups.getByRole('button',{name:'Retained drafts: 1',exact:true}).click();await expect(groups).toContainText(label);
   const original=await page.evaluate(key=>localStorage.getItem(key),key);expect(JSON.parse(original).value).toBe(raw);const pending=page.waitForEvent('download');await groups.getByRole('button',{name:'Export original tool input wrapper',exact:true}).click();expect(await readFile(await(await pending).path(),'utf8')).toBe(original);
   await groups.getByRole('button',{name:'Open retained tool input',exact:true}).click();await expect(dialog).toHaveCount(0);await expect(page.locator('#research-input')).toHaveValue(raw);
   expect(submissions).toEqual([]);expect(overflow).toBe(false);const saved=await f.read();expect(saved.state.sequence).toBe(f.work.state.sequence);expect(saved.state.reference).toEqual(f.work.state.reference);expect(saved.events.filter(event=>['analysis','research','annotation','edit'].includes(event.type))).toEqual([]);expect(f.errors).toEqual([]);expect(f.overflow()).toBe(false);
  }finally{await testInfo.attach('research-original-input-recovery',{body:JSON.stringify({layout,kind,workspace:f.work.id,submissions,writes:f.writes,errors:f.errors,overflow:overflow||f.overflow()}),contentType:'application/json'});}
 });
 test(`${layout}: original user-edited optimizer input is inventoried, exported and reopened through the exact tool`,async({page},testInfo)=>{
  const f=await fixture(page,layout),raw='{"sequence":"ACGT","pattern":"ACGT","extension":9007199254740993,';
  const optimizerRequests=[];let optimizerOverflow=false;page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.startsWith('/api/optimize/')){if(optimizerRequests.length===8)optimizerOverflow=true;else optimizerRequests.push(new URL(request.url()).pathname);}});
  const key='biolens:tool-draft:v2:'+JSON.stringify([f.user.id,f.work.id,'optimization:tool:motif','input']);
  try{
   await f.open();await invokeWorkspaceCommand(page,'Motif detection');const editor=page.locator('#solver-input');await expect(editor).toBeVisible();await editor.fill(raw);
   const badge=page.locator('.recovery-attention-badge').getByRole('button',{name:'Retained recovery data',exact:true});await expect(badge).toBeVisible();await badge.click();
   let dialog=page.getByRole('dialog',{name:'Recovery & conflicts',exact:true}),groups=dialog.getByRole('region',{name:'Recovery center groups',exact:true});await groups.getByRole('button',{name:'Retained drafts: 1',exact:true}).click();await expect(groups).toContainText('Motif detection');await expect(groups).toContainText('does not mean a scientific run was submitted');
   const original=await page.evaluate(key=>localStorage.getItem(key),key);expect(JSON.parse(original).value).toBe(raw);const pending=page.waitForEvent('download');await groups.getByRole('button',{name:'Export original tool input wrapper',exact:true}).click();expect(await readFile(await(await pending).path(),'utf8')).toBe(original);
   await groups.getByRole('button',{name:'Open retained tool input',exact:true}).click();await expect(dialog).toHaveCount(0);await expect(editor).toHaveValue(raw);
   await page.reload();await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await page.locator('.recovery-attention-badge').getByRole('button',{name:'Retained recovery data',exact:true}).click();
   dialog=page.getByRole('dialog',{name:'Recovery & conflicts',exact:true});groups=dialog.getByRole('region',{name:'Recovery center groups',exact:true});await groups.getByRole('button',{name:'Retained drafts: 1',exact:true}).click();await groups.getByRole('button',{name:'Open retained tool input',exact:true}).click();await expect(page.locator('#solver-input')).toHaveValue(raw);
   const saved=await f.read();expect(saved.state.sequence).toBe(f.work.state.sequence);expect(saved.state.reference).toEqual(f.work.state.reference);expect(saved.events.filter(event=>['annotation','edit','analysis'].includes(event.type))).toEqual([]);expect(f.writes.filter(row=>['annotation','edit','analysis'].includes(row.body.type))).toEqual([]);expect(optimizerRequests).toEqual([]);expect(optimizerOverflow).toBe(false);expect(f.errors).toEqual([]);expect(f.overflow()).toBe(false);
  }finally{await testInfo.attach('owned-tool-input-recovery-observations',{body:JSON.stringify({layout,workspace:f.work.id,writes:f.writes,errors:f.errors,overflow:f.overflow()}),contentType:'application/json'});}
 });
 test(`${layout}: owned recovery badge opens the actual retained numeric preparation without submitting`,async({page},testInfo)=>{
  const f=await fixture(page,layout),raw='-0.4, 0.2;\n 0.6, 0.4';
  try{
   await f.open();await invokeWorkspaceCommand(page,'Locus sketch');let form=await numericForm(page);await form.getByRole('textbox',{name:'Locus sketch points',exact:true}).fill(raw);
   await invokeWorkspaceCommand(page,'Orbit molecule');await expect(form).toHaveCount(0);
   const badge=page.locator('.recovery-attention-badge').getByRole('button',{name:'Retained recovery data',exact:true});await expect(badge).toBeVisible();await badge.click();
   const dialog=page.getByRole('dialog',{name:'Recovery & conflicts',exact:true}),groups=dialog.getByRole('region',{name:'Recovery center groups',exact:true});
   await groups.getByRole('button',{name:'Retained drafts: 1',exact:true}).click();await expect(groups).toContainText('Groups can overlap');await expect(groups).toContainText('not an inventory of every local form field');
   await groups.getByRole('button',{name:'Open retained preparation',exact:true}).click();await expect(dialog).toHaveCount(0);
   form=await numericForm(page);await expect(form.getByRole('textbox',{name:'Locus sketch points',exact:true})).toHaveValue(raw);
   const saved=await f.read();expect(saved.state.sequence).toBe(f.work.state.sequence);expect(saved.state.reference).toEqual(f.work.state.reference);expect(saved.state.sequenceRevision).toEqual(f.work.state.sequenceRevision);
   expect(f.writes.filter(row=>['annotation','edit','analysis'].includes(row.body.type))).toEqual([]);expect(saved.events.filter(event=>['annotation','edit','analysis'].includes(event.type))).toEqual([]);expect(f.errors).toEqual([]);expect(f.overflow()).toBe(false);
  }finally{await testInfo.attach('owned-recovery-preparation-observations',{body:JSON.stringify({layout,workspace:f.work.id,writes:f.writes,errors:f.errors,overflow:f.overflow()}),contentType:'application/json'});}
 });
 test(`${layout}: owned rejected original archives and exports unchanged while another original stays paused`,async({page},testInfo)=>{
  const f=await fixture(page,layout),request={workspaceId:f.work.id,userId:f.user.id,id:crypto.randomUUID(),revision:f.work.revision,type:'edit',payload:{start:-1,end:1,sequence:'T'}};
  // Actual server validation, then the existing retained-original protocol.
  const rejected=await page.request.post(`/api/workspaces/${f.work.id}/events`,{data:request});expect(rejected.status()).toBe(400);const failure=await rejected.json();
  const entry=updateRecovery(createRecoveryEntry(request),{status:'rejected',error:failure.error});
  const queued=createRecoveryEntry({...request,id:crypto.randomUUID(),type:'annotation',payload:{kind:'highlight',start:2,end:4,label:'SIMULATED paused original',color:'#66dfb1'}});
  const entryKey='biolens.recovery.v1:'+entry.key,queuedKey='biolens.recovery.v1:'+queued.key,queuedRaw=JSON.stringify(queued),archiveKey='biolens.recovery-archive.v1:'+entry.key;
  await page.addInitScript(({actor,id,entryKey,entry,queuedKey,queuedRaw})=>{localStorage.setItem(entryKey,JSON.stringify(entry));localStorage.setItem(queuedKey,queuedRaw);localStorage.setItem('biolens.sync-pause.v1:'+JSON.stringify([actor,id]),JSON.stringify({schema:'biolens-sync-pause/1',paused:true}));},{actor:f.user.id,id:f.work.id,entryKey,entry,queuedKey,queuedRaw});
  const before=await f.read();f.writes.length=0;
  try{
   await f.open();await page.locator('.recovery-attention-badge').getByRole('button',{name:'Review recovery',exact:true}).click();
   const dialog=page.getByRole('dialog',{name:'Recovery & conflicts',exact:true}),groups=dialog.getByRole('region',{name:'Recovery center groups',exact:true});
   await expect(groups.getByRole('button',{name:'Saving: 1',exact:true})).toBeVisible();await expect(groups).toContainText(request.id);await expect(groups).toContainText('Recorded requested offsets [-1, 1). This recorded interval is invalid.');
   await inspectOriginalRecoveryControls(dialog);const original=dialog.getByRole('region',{name:'Original recovery controls',exact:true}).locator('article').filter({has:page.locator('h3').filter({hasText:'Unapplied local edit proposal'})});
   await expect(original.locator('pre')).toContainText('"start": -1');await original.getByRole('button',{name:'Archive unapplied proposal locally',exact:true}).click();
   await expect.poll(()=>page.evaluate(key=>localStorage.getItem(key),entryKey)).toBeNull();
   const archivedRaw=await page.evaluate(key=>localStorage.getItem(key),archiveKey);expect(JSON.parse(archivedRaw)).toEqual({...entry,archivedAt:expect.any(Number)});
   await groups.getByRole('button',{name:'Archived: 1',exact:true}).click();await expect(groups).toContainText('This is not server cancellation.');await expect(groups).toContainText(request.id);
   const downloadEvent=page.waitForEvent('download');await groups.getByRole('button',{name:'Export archived original',exact:true}).click();const download=await downloadEvent;expect(await readFile(await download.path(),'utf8')).toBe(archivedRaw);
   expect(await page.evaluate(key=>localStorage.getItem(key),queuedKey)).toBe(queuedRaw);const saved=await f.read();expect(saved.state.sequence).toBe(before.state.sequence);expect(saved.events).toEqual(before.events);expect(saved.revision).toBe(before.revision);expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);expect(f.overflow()).toBe(false);
  }finally{await testInfo.attach('owned-recovery-archive-observations',{body:JSON.stringify({layout,workspace:f.work.id,originalId:request.id,queuedId:queued.request.id,writes:f.writes,errors:f.errors,overflow:f.overflow()}),contentType:'application/json'});}
 });
}
