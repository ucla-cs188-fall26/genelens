import {test,expect} from '@playwright/test';
import {decodeEditorDraftSync} from '../shared/editor-draft-codec.js';

for(const layout of ['Studio','Immersive'])for(const loading of ['blocked','delayed']){
 test(`${layout}: ${loading} optional production hash chunk preserves synchronous draft and reload recovery`,async({page},testInfo)=>{
  const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
  let work=await(await page.request.post('/api/workspaces',{data:{name:'Optional hash fallback'}})).json();
  const sequence='ACGT'.repeat(24),expected='T'+sequence.slice(1);
  for(const [type,payload]of [['load',{genome:'custom',chrom:'hash-fallback',start:0,sequence,source:'SIMULATED',tracks:[]}],['view',{center:48,span:72,sceneLevel:'sequence',dockOpen:true}]]){
   const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok()).toBeTruthy();work=(await response.json()).workspace;
  }
  const draftKey=`biolens:draft:${work.id}:custom:hash-fallback:0:+`,errors=[],chunks=[],attempts=[];
  page.on('pageerror',error=>errors.push(error.message));
  let releaseChunk,releaseWrite,chunkReleased=false,continuedChunks=0;
  const chunkGate=new Promise(resolve=>releaseChunk=()=>{chunkReleased=true;resolve();}),writeGate=new Promise(resolve=>releaseWrite=resolve);
  // Deliberately match the actual built lazy chunk; no fake hash service/global.
  await page.route(/\/assets\/editor-draft-hash-wasm-[^/]+\.js(?:\?.*)?$/,async route=>{
   chunks.push(route.request().url());if(loading==='blocked')return route.abort('failed');
   await chunkGate;await route.continue();continuedChunks++;
  });
  await page.addInitScript(({userId,workspaceId,layout,draftKey})=>{
   localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+userId,JSON.stringify({workspaceId}));
   const key='biolens:layout:'+userId;if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));
   window.hashFallbackObservations=[];window.hashFallbackRetry=false;
   // Native bubbling listener runs after React's root input handler, before
   // returning from this trusted input event or receiving a held server ACK.
   document.addEventListener('input',event=>{if(event.isTrusted&&event.target.getAttribute('aria-label')==='Edit DNA bases directly')window.hashFallbackObservations.push({value:event.target.value,raw:localStorage.getItem(draftKey)});});
   document.addEventListener('click',event=>{if(event.isTrusted&&event.target.closest('button')?.textContent==='Retry sync')window.hashFallbackRetry=true;},true);
  },{userId:user.id,workspaceId:work.id,layout,draftKey});
  await page.route(`**/api/workspaces/${work.id}/events`,async route=>{
   const body=route.request().postDataJSON();if(body.type!=='edit')return route.continue();attempts.push(body);
   if(attempts.length===1)await writeGate;
   if(!await page.evaluate(()=>window.hashFallbackRetry))return route.fulfill({status:503,json:{error:'Controlled recovery outage'}});
   await route.continue();
  });
  const editor=page.locator('.studio-bottom-dock').getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
  const read=async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json();
  let synchronous;
  try{
   // DOM readiness only: a deliberately held script must not block opening.
   await page.goto('/',{waitUntil:'domcontentloaded'});await expect(editor).toHaveValue(sequence);await expect.poll(()=>chunks.length).toBeGreaterThan(0);
   await editor.focus();await editor.press('Control+Home');await editor.press('Shift+ArrowRight');await editor.press('T');
   await expect(editor).toHaveValue(expected);await expect.poll(()=>attempts.length).toBe(1);
   synchronous=await page.evaluate(()=>window.hashFallbackObservations.at(-1));expect(synchronous.value).toBe(expected);
   const decoded=decodeEditorDraftSync(synchronous.raw);expect(decoded.status).toBe('ready');expect(decoded.draft.sequence).toBe(expected);expect(decoded.draft.journal.operations.map(operation=>operation.id)).toEqual([attempts[0].id]);
   expect((await read()).state.sequence).toBe(sequence);expect((await read()).events.filter(event=>event.type==='edit')).toEqual([]);
   if(loading==='delayed')expect(chunkReleased).toBe(false);
   releaseWrite();await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();releaseChunk();
   if(loading==='delayed')await expect.poll(()=>continuedChunks).toBeGreaterThan(0);
   await page.reload({waitUntil:'domcontentloaded'});await expect(editor).toHaveValue(expected);await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();
   const restored=decodeEditorDraftSync(await page.evaluate(key=>localStorage.getItem(key),draftKey));expect(restored.status).toBe('ready');expect(restored.draft.sequence).toBe(expected);expect(restored.draft.journal.operations[0].id).toBe(attempts[0].id);
   await page.getByRole('button',{name:'Retry sync',exact:true}).click();await expect.poll(async()=>(await read()).state.sequence).toBe(expected);
   await expect.poll(()=>page.evaluate(key=>localStorage.getItem(key),draftKey)).toBeNull();await expect(editor).toHaveValue(expected);
   const edits=(await read()).events.filter(event=>event.type==='edit');expect(edits).toHaveLength(1);expect(edits[0].id).toBe(attempts[0].id);expect(new Set(attempts.map(attempt=>attempt.id)).size).toBe(1);expect(errors).toEqual([]);
  }finally{
   releaseWrite();releaseChunk();await testInfo.attach('optional-hash-fallback',{contentType:'application/json',body:JSON.stringify({layout,loading,chunks,attempts,synchronous,errors})});
  }
 });
}
