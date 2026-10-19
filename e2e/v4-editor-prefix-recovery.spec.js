import {test,expect} from '@playwright/test';
import {decodeEditorDraftSync} from '../shared/editor-draft-codec.js';

for(const layout of ['studio','immersive'])test(`${layout}: native multi-edit prefix survives first ACK, suffix outage and original-ID reload recovery`,async({page},testInfo)=>{
 const guest=await page.request.post('/api/auth/guest',{data:{}});expect(guest.ok()).toBeTruthy();const {user}=await guest.json();
 const created=await page.request.post('/api/workspaces',{data:{name:'SIMULATED prefix recovery'}});expect(created.ok()).toBeTruthy();let work=await created.json();
 const original='ACGT'.repeat(24),origin=900000,chrom='prefix-recovery';
 const read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBeTruthy();return response.json();};
 for(const [type,payload]of [['load',{genome:'custom',chrom,start:origin,sequence:original,source:'SIMULATED',tracks:[]}],['view',{center:origin+48,span:72,sceneLevel:'sequence',dockOpen:true}]]){
  const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload,compact:true}});expect(response.ok()).toBeTruthy();const ack=await response.json();expect(ack.event.type).toBe(type);work=await read();expect(work.revision).toBe(ack.revision);
 }
 const baseline=work,key=`biolens:draft:${work.id}:custom:${chrom}:${origin}:+`,errors=[],attempts=[],receipt={blockedSockets:0,blockedSnapshotReads:0,firstCommittedId:null,firstAckReleased:false,retryIntents:[],scope:'Real SIMULATED custom DNA and real server event commits. Browser WebSocket deliberately unavailable. Workspace snapshot GETs unavailable only while first committed HTTP ACK is held, preventing alternate own-ACK delivery. Not collaboration/performance qualification.'};
 await page.addInitScript(({userId,workspaceId,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout,arrangements:{[layout]:{dockOpen:true}}}));
  window.prefixRetryIntents=[];document.addEventListener('click',event=>{if(event.isTrusted&&event.target.closest('button')?.textContent==='Retry sync')window.prefixRetryIntents.push(Date.now());},true);
 },{userId:user.id,workspaceId:work.id,layout});
 page.on('pageerror',error=>errors.push(error.message));await page.routeWebSocket('**/*',socket=>{receipt.blockedSockets++;socket.onMessage(()=>{});});
 let releaseFirst,holdingFirst=false;const gate=new Promise(resolve=>{releaseFirst=resolve;});
 const unavailable={status:503,json:{error:'SIMULATED suffix save outage; retain original operation IDs.'}};
 await page.route(new RegExp(`/api/workspaces/${work.id}(?:\\?.*)?$`),async route=>{
  if(holdingFirst&&route.request().method()==='GET'){receipt.blockedSnapshotReads++;return route.fulfill({status:503,json:{error:'SIMULATED alternate snapshot ACK unavailable while original response held.'}});}return route.continue();
 });
 await page.route(`**/api/workspaces/${work.id}/events`,async route=>{
  const body=route.request().postDataJSON();if(body.type!=='edit')return route.continue();
  const clicks=await page.evaluate(()=>window.prefixRetryIntents);attempts.push({id:body.id,payload:body.payload,revision:body.revision,retryIntents:[...clicks]});
  if(receipt.firstCommittedId===null){
   receipt.firstCommittedId=body.id;holdingFirst=true;
   const response=await route.fetch();expect(response.ok()).toBeTruthy();const ack=await response.json();expect(ack.event).toMatchObject({id:body.id,type:'edit',userId:user.id});
   await gate;holdingFirst=false;receipt.firstAckReleased=true;return route.fulfill({response});
  }
  if(!clicks.length)return route.fulfill(unavailable); // no server dispatch during outage
  return route.continue();
 });
 const editor=page.locator('.studio-bottom-dock').getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
 const retained=async()=>decodeEditorDraftSync(await page.evaluate(key=>localStorage.getItem(key),key));
 let ids=[],beforeReload,afterReload;
 try{
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(editor).toHaveValue(original);await expect.poll(()=>receipt.blockedSockets).toBeGreaterThan(0);
  await editor.focus();await editor.press('Control+Home');await editor.press('Shift+ArrowRight');await editor.press('T');
  await expect.poll(async()=>{const saved=await read();return saved.events.filter(event=>event.type==='edit').length;}).toBe(1);
  expect(receipt.firstAckReleased).toBe(false);await editor.press('G');await editor.press('C');const expected='TGC'+original.slice(1);await expect(editor).toHaveValue(expected);
  const prefix=await retained();expect(prefix.status).toBe('ready');expect(prefix.draft.sequence).toBe(expected);expect(prefix.draft.journal.operations).toHaveLength(3);ids=prefix.draft.journal.operations.map(operation=>operation.id);expect(new Set(ids).size).toBe(3);expect(ids[0]).toBe(receipt.firstCommittedId);expect(attempts.map(attempt=>attempt.id)).toEqual([ids[0]]);
  const committedFirst=await read();expect(committedFirst.state.sequence).toBe('T'+original.slice(1));expect(committedFirst.events.filter(event=>event.type==='edit').map(event=>event.id)).toEqual([ids[0]]);
  releaseFirst();await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();await expect.poll(()=>attempts.some(attempt=>attempt.id===ids[1])).toBe(true);
  beforeReload=await retained();expect(beforeReload.status).toBe('ready');expect(beforeReload.draft.sequence).toBe(expected);expect(beforeReload.draft.journal.operations.map(operation=>operation.id)).toEqual(ids);
  await page.reload();await expect(editor).toHaveValue(expected);await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();afterReload=await retained();expect(afterReload.status).toBe('ready');expect(afterReload.draft.sequence).toBe(expected);expect(afterReload.draft.journal.operations.map(operation=>operation.id)).toEqual(ids);
  const duringOutage=await read();expect(duringOutage.state.sequence).toBe(committedFirst.state.sequence);expect(duringOutage.events.filter(event=>event.type==='edit').map(event=>event.id)).toEqual([ids[0]]);
  await page.getByRole('button',{name:'Retry sync',exact:true}).click();await expect.poll(async()=>(await read()).state.sequence).toBe(expected);await expect.poll(()=>page.evaluate(key=>localStorage.getItem(key),key)).toBeNull();await expect(editor).toHaveValue(expected);
  const final=await read(),edits=final.events.filter(event=>event.type==='edit');expect(edits).toHaveLength(3);expect(edits.map(event=>event.id)).toEqual(ids);expect(edits.every(event=>event.userId===user.id)).toBe(true);expect(new Set(attempts.map(attempt=>attempt.id))).toEqual(new Set(ids));
  expect(final.state.genome).toBe(baseline.state.genome);expect(final.state.chrom).toBe(chrom);expect(final.state.start).toBe(origin);expect(final.state.source).toEqual(baseline.state.source);expect(final.state.annotations).toEqual(baseline.state.annotations);expect(final.state.freeformAnnotations).toEqual(baseline.state.freeformAnnotations);
  receipt.retryIntents=await page.evaluate(()=>window.prefixRetryIntents);expect(receipt.retryIntents).toHaveLength(1);expect(attempts.filter(attempt=>attempt.retryIntents.length).every(attempt=>ids.slice(1).includes(attempt.id))).toBe(true);expect(errors).toEqual([]);
 }finally{releaseFirst();await testInfo.attach('native-prefix-recovery',{contentType:'application/json',body:JSON.stringify({layout,receipt,attempts,ids,beforeReload,afterReload,errors})});}
});
