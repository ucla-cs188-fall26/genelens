import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {verifyProjectArchive} from '../shared/project-archive.js';

for(const layout of ['Studio','Immersive'])test(`${layout}: selection refresh retains only independent real-worker layers and invalidates them on DNA edit`,async({page},testInfo)=>{
 const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();
 let work=await(await page.request.post('/api/workspaces',{data:{name:'Selection partial binding'}})).json();
 const sequence='GAATTC'+'ACGT'.repeat(38)+'GG',errors=[],scientific=[],observations=[];
 for(const [type,payload]of [['load',{genome:'custom',chrom:'partial-selection',start:0,sequence,source:'SIMULATED',tracks:[]}],['view',{center:80,span:160,sceneLevel:'sequence',dockOpen:true}]]){
  const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok()).toBeTruthy();work=(await response.json()).workspace;
 }
 await page.addInitScript(({owner,userId,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:owner}));
  localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:true,collection:'restriction-v1',orfs:false,guides:true,primers:true,primerLength:15}));
  // Computation is untouched. Delay delivery only on this workspace's automatic
  // worker; replay the original response through its ordinary onmessage handler.
  const Original=Worker,control=window.selectionWorkerHold={armed:false,held:[],seen:[],release(){this.armed=false;for(const row of this.held.splice(0)){row.worker.releasing=true;row.worker.dispatchEvent(new MessageEvent('message',{data:row.data}));row.worker.releasing=false;}}};
  window.Worker=class extends Original{
   constructor(...args){super(...args);this.targeted=String(args[0]).includes('automatic-analysis.worker');this.inputs=new Map();this.addEventListener('message',event=>{
    if(!this.targeted||this.releasing)return;const input=this.inputs.get(event.data.id);if(input?.owner!==owner)return;
    control.seen.push({id:event.data.id,range:input.range,sequence:input.state.sequence,error:event.data.error});
    if(control.armed){event.stopImmediatePropagation();control.held.push({worker:this,data:event.data,input});}
   });}
   postMessage(data,...rest){if(this.targeted&&data?.id)this.inputs.set(data.id,data.input);return super.postMessage(data,...rest);}
  };
 },{owner:work.id,userId:user.id,layout});
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/\/optimize\/|\/research\/|\/train$|\/generate$|\/alphafold\/(jobs|similarity)$/.test(new URL(request.url()).pathname))scientific.push(request.url());});
 const panel=page.getByRole('region',{name:'Automatic local analysis'}),editor=page.locator('.studio-bottom-dock').getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
 const read=async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json();
 async function range(start,end){await editor.focus();await editor.press('Control+Home');for(let i=0;i<start;i++)await editor.press('ArrowRight');await page.keyboard.down('Shift');for(let i=start;i<end;i++)await editor.press('ArrowRight');await page.keyboard.up('Shift');await expect.poll(()=>editor.evaluate(node=>[node.selectionStart,node.selectionEnd])).toEqual([start,end]);}
 async function archive(){const download=page.waitForEvent('download');await page.locator('.sidebar-bottom').getByRole('button',{name:'Export workspace',exact:true}).click();const bundle=JSON.parse(await fs.readFile(await(await download).path(),'utf8'));expect(await verifyProjectArchive(bundle)).toBe(true);return bundle.archive.sections.evidence;}
 async function arm(){await page.evaluate(()=>{window.selectionWorkerHold.armed=true;});}
 async function held(){await expect.poll(()=>page.evaluate(()=>window.selectionWorkerHold.held.length)).toBeGreaterThan(0);}
 async function release(){await page.evaluate(()=>window.selectionWorkerHold.release());}
 try{
  await page.goto('/');await expect(editor).toHaveValue(sequence);
  if(!await page.getByRole('button',{name:'Close workspace controls',exact:true}).isVisible())await page.getByRole('button',{name:'Workspace controls',exact:true}).first().click();
  await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();await page.getByRole('button',{name:'Automatic local context',exact:true}).click();
  await range(40,44);await expect(panel.getByRole('status').first()).toContainText('ready');await expect(panel.getByText(/^Selection: 4 positions/)).toBeVisible();
  const baseline=await archive();expect(baseline.automaticSnapshot.selection.range).toMatchObject({start:40,end:44});expect(baseline.automaticSnapshot.motifs.total).toBeGreaterThan(0);expect(baseline.automaticSnapshot.guides).toBeTruthy();expect(baseline.automaticSnapshot.primers).toBeTruthy();
  await arm();await range(40,50);await held();
  await expect(panel.getByText(/Selection summary is pending for \[40, 50\)/)).toBeVisible();await expect(panel.getByText(/^Selection: /)).toHaveCount(0);
  await expect(panel.locator('summary').filter({hasText:/^Motifs/})).toBeVisible();await expect(panel.locator('summary').filter({hasText:/^Guide candidates|^Primer geometry/})).toHaveCount(0);
  const partial=await archive(),result=partial.automaticSnapshot;
  expect(result.presentation).toMatchObject({status:'partial-pending',selection:{status:'pending',range:{start:40,end:50}}});expect(result.selection).toBeUndefined();expect(result.guides).toBeUndefined();expect(result.primers).toBeUndefined();expect(result.motifs).toEqual(baseline.automaticSnapshot.motifs);expect(result.source).toEqual(baseline.automaticSnapshot.source);
  for(const layer of ['guides','primers'])expect(result.layerStates[layer]).toMatchObject({status:'pending',dependencyKey:null,requestedRange:{start:40,end:50}});
  expect(partial.displayedSnapshot.tracks.find(track=>track.id==='automatic-motifs')).toEqual(baseline.displayedSnapshot.tracks.find(track=>track.id==='automatic-motifs'));
  expect(partial.displayedSnapshot.tracks.filter(track=>['automatic-guides','automatic-primers'].includes(track.id))).toEqual([]);
  expect((await read()).state.sequence).toBe(sequence);expect((await read()).events.filter(event=>event.type==='edit')).toHaveLength(0);
  await release();await expect(panel.getByRole('status').first()).toContainText('ready');await expect(panel.getByText(/^Selection: 10 positions/)).toBeVisible();
  const full=await archive();expect(full.automaticSnapshot.presentation).toBeUndefined();expect(full.automaticSnapshot.selection.range).toMatchObject({start:40,end:50});expect(full.automaticSnapshot.guides).toBeTruthy();expect(full.automaticSnapshot.primers).toBeTruthy();
  await arm();await range(40,46);await held();await expect(panel.getByText(/Selection summary is pending/)).toBeVisible();
  await range(2,3);await editor.press('C');const expected='GACTTC'+sequence.slice(6);await expect.poll(async()=>(await read()).state.sequence).toBe(expected);
  await expect(panel.getByText(/Selection summary is pending/)).toHaveCount(0);await expect(panel.locator('summary').filter({hasText:/^Motifs/})).toHaveCount(0);
  const invalidated=await archive();expect(invalidated.displayedSnapshot.tracks.filter(track=>track.id.startsWith('automatic-'))).toEqual([]);
  if(invalidated.automaticSnapshot)expect(invalidated.automaticSnapshot.source.sequence).toBe(sequence); // Retained original evidence, never falsely rebound.
  await release();await expect(panel.getByRole('status').first()).toContainText('ready');const latest=await archive();expect(latest.automaticSnapshot.source.sequence).toBe(expected);expect(latest.automaticSnapshot.presentation).toBeUndefined();expect((await read()).events.filter(event=>event.type==='edit')).toHaveLength(1);
  observations.push({baseline,partial,full,invalidated,latest});expect(errors).toEqual([]);expect(scientific).toEqual([]);
 }finally{
  await page.evaluate(()=>window.selectionWorkerHold?.release()).catch(()=>{});
  const worker=await page.evaluate(()=>({seen:window.selectionWorkerHold?.seen,remaining:window.selectionWorkerHold?.held.length})).catch(()=>null);
  await testInfo.attach('selection-partial-binding',{contentType:'application/json',body:JSON.stringify({layout,observations,worker,errors,scientific})});
 }
});
