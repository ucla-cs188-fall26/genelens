import {openExactPrecision} from './helpers/exact-precision.js';
import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {verifyProjectArchive} from '../shared/project-archive.js';

// Real server edits and real scientific workers. Only worker response delivery
// and the explicitly scoped persistence failure are controlled, not computation.
async function fixture(page,layout,dockOpen){
 const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();
 let work=await(await page.request.post('/api/workspaces',{data:{name:`Draft publication ${layout}`}})).json();
 const sequence='GAATTC'+'ACGT'.repeat(22)+'GG',errors=[],scientific=[];
 for(const [type,payload]of [['load',{genome:'custom',chrom:'draft-publication',start:0,sequence,source:'SIMULATED',tracks:[]}],['view',{center:48,span:96,sceneLevel:'sequence',dockOpen}]]){
  const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok()).toBeTruthy();work=(await response.json()).workspace;
 }
 const draftKey=`biolens:draft:${work.id}:custom:draft-publication:0:+`;
 await page.addInitScript(({owner,userId,layout,dockOpen,draftKey})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:owner}));
  localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen},immersive:{dockOpen}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:true,collection:'restriction-v1',orfs:false,guides:false,primers:false}));
  const setItem=Storage.prototype.setItem;window.draftQuota=false;
  Storage.prototype.setItem=function(key,value){if(window.draftQuota&&this===localStorage&&key===draftKey)throw new DOMException('Controlled exact draft quota','QuotaExceededError');return setItem.call(this,key,value);};
  const Original=Worker,control=window.draftWorkerHold={armed:false,held:[],release(){this.armed=false;for(const row of this.held.splice(0)){row.worker.releasing=true;row.worker.dispatchEvent(new MessageEvent('message',{data:row.data}));row.worker.releasing=false;}}};
  window.Worker=class extends Original{
   constructor(...args){super(...args);this.targeted=String(args[0]).includes('automatic-analysis.worker');this.inputs=new Map();this.addEventListener('message',event=>{
    if(!this.targeted||this.releasing||this.inputs.get(event.data.id)?.owner!==owner)return;
    if(control.armed){event.stopImmediatePropagation();control.held.push({worker:this,data:event.data});}
   });}
   postMessage(data,...rest){if(this.targeted&&data?.id)this.inputs.set(data.id,data.input);return super.postMessage(data,...rest);}
  };
 },{owner:work.id,userId:user.id,layout,dockOpen,draftKey});
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/\/optimize\/|\/research\/|\/train$|\/generate$|\/alphafold\/(jobs|similarity)$/.test(new URL(request.url()).pathname))scientific.push(request.url());});
 const panel=page.getByRole('region',{name:'Automatic local analysis'});
 async function archive(){
  if(!await page.getByRole('button',{name:'Close workspace controls',exact:true}).isVisible())await page.getByRole('button',{name:'Workspace controls',exact:true}).first().click();
  const pending=page.waitForEvent('download');await page.locator('.sidebar-bottom').getByRole('button',{name:'Export workspace',exact:true}).click();
  const bundle=JSON.parse(await fs.readFile(await(await pending).path(),'utf8'));expect(await verifyProjectArchive(bundle)).toBe(true);
  // Archive controls are an overlay: dismiss normally before interacting with
  // recovery buttons underneath, without force-clicking through the sidebar.
  await page.getByRole('button',{name:'Close workspace controls',exact:true}).click();
  return bundle.archive.sections.evidence;
 }
 await page.goto('/');await expect(page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true})).toHaveAttribute('aria-pressed','true');
 await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();await page.getByRole('button',{name:'Automatic local context',exact:true}).click();
 await expect(panel.getByRole('status').first()).toContainText('ready');const baseline=await archive();expect(baseline.automaticSnapshot.source.sequence).toBe(sequence);expect(baseline.automaticSnapshot.motifs.total).toBeGreaterThan(0);
 return {work,sequence,draftKey,panel,baseline,archive,errors,scientific,read:async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json(),arm:()=>page.evaluate(()=>{window.draftWorkerHold.armed=true;}),release:()=>page.evaluate(()=>window.draftWorkerHold.release()),held:()=>expect.poll(()=>page.evaluate(()=>window.draftWorkerHold.held.length)).toBeGreaterThan(0)};
}
async function replaceThird(editor){await editor.focus();await editor.press('Control+Home');await editor.press('ArrowRight');await editor.press('ArrowRight');await editor.press('Shift+ArrowRight');await expect.poll(()=>editor.evaluate(node=>[node.selectionStart,node.selectionEnd])).toEqual([2,3]);await editor.press('C');}
async function assertSaveSurfaces(page,{pending}){
 await page.getByRole('button',{name:'Workspace controls',exact:true}).first().click();
 try{
  for(const selector of ['.collection-status','.save-state']){
   const status=page.locator(selector);await expect(status).toBeVisible();
   if(pending){
    await expect(status).toContainText(/Sync pending.*(?:local operation\(s\)|unsynced local DNA)/);
    await expect(status).not.toContainText('all changes saved');
   }else await expect(status).toContainText('all changes saved');
  }
 }finally{await page.getByRole('button',{name:'Close workspace controls',exact:true}).click();}
}

for(const layout of ['Studio','Immersive']){
 test(`${layout}: actual scene lens draft invalidates ready predictions and saves exact DNA once`,async({page},testInfo)=>{
  const f=await fixture(page,layout,false),observations=[];
  try{
   const annotate=page.locator('.studio-menu').filter({has:page.locator('summary').filter({hasText:/^Annotate$/})});await annotate.locator('summary').click();await annotate.getByRole('button',{name:'Highlight interval',exact:true}).click();
   await openExactPrecision(page);
await page.getByLabel('Selection first base',{exact:true}).fill('3');await page.getByLabel('Selection last base',{exact:true}).fill('3');await page.getByRole('button',{name:'Select exact interval',exact:true}).click();
   await page.locator('.studio-menu > summary').filter({hasText:/^Edit$/}).click();await page.getByRole('button',{name:'Edit DNA directly',exact:true}).click();
   const lens=page.getByRole('region',{name:'Local sequence lens'}),editor=lens.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});await expect(lens).toBeVisible();await expect(editor).toHaveValue(f.sequence);await expect(page.locator('.studio-bottom-dock')).toBeHidden();
   await expect(f.panel.getByRole('status').first()).toContainText('ready');await f.arm();await replaceThird(editor);await f.held();
   const expected='GACTTC'+f.sequence.slice(6);await expect(editor).toHaveValue(expected);await expect.poll(async()=>(await f.read()).state.sequence).toBe(expected);
   await expect(f.panel.locator('summary').filter({hasText:/^Motifs/})).toHaveCount(0);
   const pending=await f.archive();expect(pending.displayedSnapshot.tracks.filter(track=>track.id.startsWith('automatic-'))).toEqual([]);if(pending.automaticSnapshot)expect(pending.automaticSnapshot.source.sequence).toBe(f.sequence);
   await f.release();await expect(f.panel.getByRole('status').first()).toContainText('ready');const complete=await f.archive();expect(complete.automaticSnapshot.source.sequence).toBe(expected);expect(complete.automaticSnapshot.source.revision).toBe((await f.read()).state.sequenceRevision.id);expect(complete.automaticSnapshot.presentation).toBeUndefined();
   await assertSaveSurfaces(page,{pending:false});
   const edits=(await f.read()).events.filter(event=>event.type==='edit');expect(edits).toHaveLength(1);expect(edits[0].payload).toMatchObject({start:2,end:3,sequence:'C'});observations.push({pending,complete});expect(f.errors).toEqual([]);expect(f.scientific).toEqual([]);
  }finally{await f.release().catch(()=>{});await testInfo.attach('lens-draft-publication',{contentType:'application/json',body:JSON.stringify({layout,observations,errors:f.errors})});}
 });
 test(`${layout}: discarding valid quota-retained failed draft restores authoritative automatic context without a DNA write`,async({page},testInfo)=>{
  const f=await fixture(page,layout,true),attempts=[],observations=[];
  await page.route(`**/api/workspaces/${f.work.id}/events`,async route=>{const body=route.request().postDataJSON();if(body.type!=='edit')return route.continue();attempts.push(body);return route.fulfill({status:503,json:{error:'Controlled write outage; server DNA unchanged'}});});
  try{
   const dock=page.locator('.studio-bottom-dock'),editor=dock.getByRole('textbox',{name:'Edit DNA bases directly',exact:true}),warning=dock.locator('.editor-recovery-warning');
   await page.evaluate(()=>{window.draftQuota=true;});await replaceThird(editor);const expected='GACTTC'+f.sequence.slice(6);await expect(editor).toHaveValue(expected);await expect(dock.getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();await expect(warning).toContainText('memory-only');
   await expect(f.panel.getByRole('status').first()).toContainText('ready');const drafted=await f.archive();expect(drafted.automaticSnapshot.source.sequence).toBe(expected);expect(drafted.automaticSnapshot.source.revision).toMatch(/^draft:/);
   // The same scoped failed, memory-only draft must never be advertised as
   // saved in the drawer while the footer correctly reports pending recovery.
   await assertSaveSurfaces(page,{pending:true});
   const download=page.waitForEvent('download');await warning.getByRole('button',{name:'Export current recovery draft',exact:true}).click();const retained=JSON.parse(await fs.readFile(await(await download).path(),'utf8'));expect(retained.sequence).toBe(expected);expect(retained.journal.operations).toHaveLength(1);expect(new Set(attempts.map(row=>row.id))).toEqual(new Set([retained.journal.operations[0].id]));expect(await page.evaluate(key=>localStorage.getItem(key),f.draftKey)).toBeNull();
   expect((await f.read()).state.sequence).toBe(f.sequence);expect((await f.read()).events.filter(event=>event.type==='edit')).toEqual([]);
   await f.arm();await warning.getByRole('button',{name:'Discard retained recovery snapshot',exact:true}).click();await expect(editor).toHaveValue(f.sequence);await f.held();await expect(f.panel.locator('summary').filter({hasText:/^Motifs/})).toHaveCount(0);
   const pending=await f.archive();expect(pending.displayedSnapshot.tracks.filter(track=>track.id.startsWith('automatic-'))).toEqual([]);if(pending.automaticSnapshot)expect(pending.automaticSnapshot.source.sequence).toBe(expected);
   await f.release();await expect(f.panel.getByRole('status').first()).toContainText('ready');const restored=await f.archive();expect(restored.automaticSnapshot.source.sequence).toBe(f.sequence);expect(restored.automaticSnapshot.source.revision).toBe(f.work.state.sequenceRevision.id);expect(restored.automaticSnapshot.motifs).toEqual(f.baseline.automaticSnapshot.motifs);expect(await page.evaluate(key=>localStorage.getItem(key),f.draftKey)).toBeNull();expect((await f.read()).events.filter(event=>event.type==='edit')).toEqual([]);
   observations.push({drafted,pending,restored,retained,attempts});expect(f.errors).toEqual([]);expect(f.scientific).toEqual([]);
  }finally{await f.release().catch(()=>{});await testInfo.attach('discard-draft-publication',{contentType:'application/json',body:JSON.stringify({layout,observations,errors:f.errors})});}
 });
}
