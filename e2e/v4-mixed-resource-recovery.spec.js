import {test,expect} from '@playwright/test';
import {fulfillEvidenceFixture} from './helpers/evidence-progress-fixture.js';
import {applyAction} from '../shared/model.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {validateProjectBundle} from '../shared/import-format.js';
import {decodeEditorDraftSync} from '../shared/editor-draft-codec.js';
import {installMixedTimerObserver,intervalLifetimeComparison,mixedResourceTrends} from './helpers/mixed-resource-observer.js';

function configuredInteger(name,fallback,min,max){
  const raw=process.env[name];if(raw===undefined)return fallback;
  if(!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)<min||Number(raw)>max)throw new Error(`${name} must be an integer from ${min} to ${max}.`);
  return Number(raw);
}
const requestedDurationMs=configuredInteger('BIOLENS_MIXED_DURATION_MS',0,0,3600000);
const sustained=requestedDurationMs>0;
const minimumCycles=Math.max(sustained?40:24,configuredInteger('BIOLENS_MIXED_CYCLES',40,24,240));
const paceMs=configuredInteger('BIOLENS_MIXED_PACE_MS',sustained?15000:0,0,60000);
if(sustained&&(requestedDurationMs<60000||paceMs<1000||minimumCycles*paceMs>requestedDurationMs))throw new Error('Sustained mode requires duration >= 60000 ms, pace >= 1000 ms, and enough duration for minimum cycles at the requested pace.');
if(!sustained&&paceMs!==0)throw new Error('BIOLENS_MIXED_PACE_MS requires a positive BIOLENS_MIXED_DURATION_MS.');

test('AC43 mixed bounded session retains failed-save drafts, recovers evidence, and bounds live resources',async({page},testInfo)=>{
  test.setTimeout(sustained?requestedDurationMs+180000:360000);const started=Date.now();
  const sequence='ACGT'.repeat(24),edited='T'+sequence.slice(1);
  const {user}=await (await page.request.post('/api/auth/guest',{data:{}})).json();let work=await (await page.request.post('/api/workspaces',{data:{name:'Mixed resource recovery'}})).json();
  const read=async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json();
  // Import an inert, checksummed synthetic reference snapshot. A live UCSC load
  // correctly re-fetches trusted DNA and must not accept supplied fake hg38 DNA.
  for(const [type,payload] of [['load',{genome:'hg38',chrom:'chrFixture',start:0,sequence,source:'UCSC',tracks:[{id:'mixed-source',label:'Mixed source synthetic fixture',source:'UCSC',kind:'signal',type:'bigWig',features:[]}]}],['view',{center:48,span:72,sceneLevel:'sequence',dockOpen:true,camera:null}]]){const event={id:crypto.randomUUID(),revision:++work.revision,userId:user.id,time:Date.now(),type,payload};work.state=applyAction(work.state,event);work.events.push(event);}
  const archive=await createProjectArchive(work);validateProjectBundle(archive);expect(await verifyProjectArchive(archive)).toBe(true);
  const imported=await page.request.post('/api/workspaces/import',{data:archive});expect(imported.ok(),await imported.text()).toBeTruthy();work=await imported.json();work=await read();
  await page.addInitScript(installMixedTimerObserver);
  await page.addInitScript(({userId,id})=>{
    localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+userId,JSON.stringify({workspaceId:id}));
    const key='biolens:layout:'+userId;if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({layout:'studio',arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));
    // Count actual transport instances in this document, not Playwright close
    // callbacks belonging to an execution context destroyed by reload.
    const NativeWebSocket=window.WebSocket,connections=[],documentEpoch=crypto.randomUUID();let latestPresence=null;
    window.WebSocket=class extends NativeWebSocket{constructor(...args){super(...args);connections.push(this);this.addEventListener('message',event=>{try{const frame=JSON.parse(event.data);if(frame.type==='presence')latestPresence=frame.peers;}catch{}});}};
    window.mixedSocketState=()=>({documentEpoch,connections:connections.map(socket=>({url:socket.url,readyState:socket.readyState})),serverPresence:latestPresence});
  },{userId:user.id,id:work.id});
  let sourceFailed=true,rejectEdit=true,recoveryHandoff=null;const sourceRequests=[],sourceRequestObservations=[],editRequests=[],errors=[],scientific=[],sockets=[];
  const samples=[];let phase='setup',failure=null,mixedStarted=null,mixedElapsedMs=0,cycles=0;
  try {
  page.on('pageerror',error=>errors.push(error.message));page.on('websocket',socket=>{const record={url:socket.url(),createdAt:Date.now(),closed:false,presence:[]};sockets.push(record);socket.on('close',()=>{record.closed=true;record.closedAt=Date.now();});socket.on('framereceived',event=>{try{const frame=JSON.parse(String(event.payload));if(frame.type==='presence')record.presence.push({time:Date.now(),connectionIds:frame.peers.map(peer=>peer.connectionId)});}catch{}});});
  page.on('request',request=>{if(request.method()==='POST'&&/\/api\/(?:optimize\/|workspaces\/[^/]+\/(?:research\/|train$|generate$|alphafold\/(?:jobs|similarity)$))/.test(new URL(request.url()).pathname))scientific.push(request.url());});
  await page.route('**/api/genome/hg38/chromosomes',route=>route.fulfill({json:[{name:'chrFixture',size:96}]}));
  await page.route('**/api/region?*',route=>{const params=new URL(route.request().url()).searchParams;expect(params.get('genome')).toBe('hg38');expect(params.get('chrom')).toBe('chrFixture');const start=Math.max(0,Math.min(96,Number(params.get('start')))),end=Math.max(start,Math.min(96,Number(params.get('end'))));return route.fulfill({json:{genome:'hg38',chrom:'chrFixture',start,end,sequence:sequence.slice(start,end),source:'UCSC',tracks:[],warnings:[]}});});
  await page.route('**/api/track?*',route=>{
    const url=new URL(route.request().url());expect(url.searchParams.get('id')).toBe('mixed-source');expect(url.searchParams.get('genome')).toBe('hg38');expect(url.searchParams.get('chrom')).toBe('chrFixture');sourceRequests.push(url.search);
    const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));expect(Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&end>start).toBe(true);
    // chrFixture has only96bases. Prefetched out-of-contig margin tiles are
    // empty, not outages, and cannot contain the original zero record8–16.
    // Arm immediately before the deliberate retry, then change outage state at
    // its exact in-contig transport interception, not after click() resolves.
    // Otherwise the real first recovery request can correctly receive another
    // 503 and add a legitimate bounded retry to the unchanged request ceiling.
    const handoff=start<96&&recoveryHandoff?recoveryHandoff:null;if(handoff){sourceFailed=false;recoveryHandoff=null;}
    const status=start<96&&sourceFailed?503:200;
    if(sourceRequestObservations.length<4096)sourceRequestObservations.push({index:sourceRequests.length,phase,start,end,status,time:Date.now(),recoveryHandoff:handoff?.name||null});
    if(status===503)return route.fulfill({status,json:{error:'Injected evidence outage'}});
    const features=start<16&&end>8?[{id:'zero',start:8,end:16,value:0}]:[];
    return fulfillEvidenceFixture(route,{id:'mixed-source',status:'ready',features,completeness:{complete:true,returned:features.length}});
  });
  await page.route(`**/api/workspaces/${work.id}/events`,async route=>{const body=route.request().postDataJSON();if(body.type==='edit'){editRequests.push(body);if(rejectEdit){await route.fulfill({status:503,json:{error:'Injected save rejection before persistence'}});return;}}await route.continue();});
  await page.goto('/');const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');const firstDocumentEpoch=await page.evaluate(()=>window.mixedSocketState().documentEpoch);
  const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});await editor.fill(edited);await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();expect((await read()).state.sequence).toBe(sequence);
  await page.reload();await expect(canvas).toHaveAttribute('data-interaction-ready','true');expect(await page.evaluate(()=>window.mixedSocketState().documentEpoch)).not.toBe(firstDocumentEpoch);await expect(editor).toHaveValue(edited);await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();
  rejectEdit=false;await page.getByRole('button',{name:'Retry sync',exact:true}).click();await expect.poll(async()=>(await read()).state.sequence).toBe(edited);await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toHaveCount(0);expect((await read()).events.filter(event=>event.type==='edit')).toHaveLength(1);expect(editRequests.length).toBeGreaterThanOrEqual(2);expect(editRequests.length).toBeLessThanOrEqual(12);expect(new Set(editRequests.map(request=>request.id)).size).toBe(1);
  if(!await page.getByRole('button',{name:'Close workspace controls',exact:true}).isVisible())await page.getByRole('button',{name:'Workspace controls',exact:true}).first().click();
  const coverage=page.locator('summary').filter({hasText:/^Evidence sources and coverage/});await coverage.click();const source=coverage.locator('..').locator('summary').filter({hasText:/^Mixed source/});await expect(source).toContainText(/failed|partial/);await source.click();
  // Visibility/partial status does not prove automatic retries have ended.
  // Keep the outage through delivery of the real manual click; otherwise an
  // automatic recovery can correctly remove Retry before that click happens.
  const recoverSource=async(button,name)=>{await expect(source).toContainText(/^Mixed source synthetic fixture \u00b7 (?:failed|partial)(?: \u00b7|$)/);await expect(button).toBeVisible();expect(sourceFailed).toBe(true);expect(recoveryHandoff).toBeNull();expect(sourceRequestObservations.filter(row=>row.start<96).at(-1)?.status).toBe(503);const before=sourceRequests.length;recoveryHandoff={name};await button.click();await expect.poll(()=>recoveryHandoff).toBeNull();const handed=sourceRequestObservations.filter(row=>row.index>before&&row.recoveryHandoff===name);expect(handed).toHaveLength(1);expect(handed[0].status).toBe(200);await expect(source).toContainText('complete');};
  const retrySource=source.locator('..').getByRole('button',{name:'Retry this source',exact:true});await recoverSource(retrySource,'initial-recovery');
  let requestBaseline=sourceRequests.length,expectedEdits=editRequests.length,expectedSaved=1,expectedSequence=edited;expect(requestBaseline).toBeLessThanOrEqual(8);
  const socketState=()=>page.evaluate(()=>window.mixedSocketState());
  await testInfo.attach('reload-socket-diagnostics',{body:JSON.stringify({playwright:sockets,currentDocument:await socketState()},null,2),contentType:'application/json'});
  await expect.poll(async()=>(await socketState()).connections.filter(socket=>socket.readyState===1).length).toBe(1);
  // Presence enumerates actual server peer entries, including old-document
  // peers if still alive. This independently detects a genuine reload leak.
  await expect.poll(async()=>(await socketState()).serverPresence?.filter(peer=>peer.user.id===user.id).length).toBe(1);
  const assertNoEditorJournal=async()=>{await expect.poll(()=>page.evaluate(id=>Object.entries(localStorage).filter(([key])=>key.startsWith(`biolens:draft:${id}:`)).length,work.id)).toBe(0);};
  await assertNoEditorJournal();
  const sample=()=>canvas.evaluate(node=>{const detail={point:[0,0,0]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return {layout:document.querySelector('[data-layout]').dataset.layout,timers:window.mixedResourceTimers(),sockets:window.mixedSocketState(),resources:detail.snapshot?.resources,heap:performance.memory?.usedJSHeapSize??null,canvasCount:document.querySelectorAll('.scene canvas').length};});
  // Actually override the linked DNA. Leaving the derived sequence unchanged
  // intentionally keeps that field linked under AUT19, even when pattern changes.
  const manual={sequence:'C'.repeat(96),pattern:'TTAA'};
  mixedStarted=Date.now();const mixedDeadline=mixedStarted+requestedDurationMs;phase='mixed';
  for(let cycle=0;cycle<minimumCycles||Date.now()<mixedDeadline;cycle++){
    const cycleStarted=Date.now();
    phase=`cycle-${cycle+1}`;await page.evaluate(value=>window.mixedTimerPhase(value),phase);
    if(cycle>0&&cycle%10===0){
      rejectEdit=true;const next=(expectedSequence[0]==='T'?'G':'T')+expectedSequence.slice(1);await editor.fill(next);await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();expect((await read()).state.sequence).toBe(expectedSequence);
      const retained=await page.evaluate(()=>Object.entries(localStorage).filter(([key])=>key.startsWith('biolens:draft:')).map(([,value])=>value));expect(retained.map(raw=>decodeEditorDraftSync(raw)).some(result=>result.status==='ready'&&result.draft.sequence===next)).toBe(true);
      rejectEdit=false;await page.getByRole('button',{name:'Retry sync',exact:true}).click();await expect.poll(async()=>(await read()).state.sequence).toBe(next);await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toHaveCount(0);expectedSequence=next;const attempts=editRequests.slice(expectedEdits);expect(attempts.length).toBeGreaterThanOrEqual(2);expect(attempts.length).toBeLessThanOrEqual(12);expect(new Set(attempts.map(request=>request.id)).size).toBe(1);expectedEdits=editRequests.length;expectedSaved++;
      await assertNoEditorJournal();
      if(!await page.getByRole('button',{name:'Close workspace controls',exact:true}).isVisible())await page.getByRole('button',{name:'Workspace controls',exact:true}).first().click();
      if(!await coverage.evaluate(node=>node.parentElement.open))await coverage.click();sourceFailed=true;const outageBaseline=sourceRequests.length;await coverage.locator('..').getByRole('button',{name:'Retry enabled evidence',exact:true}).click();await expect(source).toContainText(/^Mixed source synthetic fixture \u00b7 (?:failed|partial)(?: \u00b7|$)/);if(!await source.evaluate(node=>node.parentElement.open))await source.click();const retrySource=source.locator('..').getByRole('button',{name:'Retry this source',exact:true});await expect(retrySource).toBeVisible();expect(sourceRequestObservations.filter(row=>row.index>outageBaseline&&row.start<96).map(row=>row.status)).toEqual([503,503,503]);await recoverSource(retrySource,`cycle-${cycle+1}-recovery`);expect(sourceRequests.length-requestBaseline).toBeLessThanOrEqual(6);requestBaseline=sourceRequests.length;
    }
    const mode=cycle%2?'Studio':'Immersive';await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:mode,exact:true}).click();await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',mode.toLowerCase());
    await page.getByRole('button',{name:'Optimization studio',exact:true}).click();await page.getByRole('button',{name:'Motif detection',exact:true}).click();if(!cycle){await page.locator('#solver-input').fill(JSON.stringify(manual));await expect(page.getByText(/^Field ownership:/)).toContainText('sequence: user-supplied');}else expect(JSON.parse(await page.locator('#solver-input').inputValue())).toEqual(manual);await page.getByRole('button',{name:'Close tool panel',exact:true}).click();
    await page.getByRole('button',{name:'AlphaFold',exact:true}).click();await expect(page.getByRole('group',{name:/^Workspace job monitoring/})).toBeVisible();await page.getByRole('button',{name:'Close tool panel',exact:true}).click();
    // Pace actual mixed operations rather than padding only the final report.
    // Each cycle still samples after the idle interval, detecting delayed leaks.
    if(paceMs){const remaining=paceMs-(Date.now()-cycleStarted);if(remaining>0)await page.waitForTimeout(remaining);}
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));samples.push({cycle:cycle+1,mixedElapsedMs:Date.now()-mixedStarted,...await sample()});const connectionState=await socketState();expect(connectionState.connections.filter(socket=>socket.readyState===0||socket.readyState===1)).toHaveLength(1);expect(connectionState.connections.filter(socket=>socket.readyState===1)).toHaveLength(1);expect(connectionState.serverPresence.filter(peer=>peer.user.id===user.id)).toHaveLength(1);expect(sourceRequests).toHaveLength(requestBaseline);expect(editRequests).toHaveLength(expectedEdits);cycles=cycle+1;
  }
  mixedElapsedMs=Date.now()-mixedStarted;expect(cycles).toBeGreaterThanOrEqual(minimumCycles);expect(mixedElapsedMs).toBeGreaterThanOrEqual(requestedDurationMs);
  for(const layout of ['studio','immersive']){const rows=samples.filter(row=>row.layout===layout).slice(2);for(const value of rows){expect(value.timers.dropped).toBe(0);value.intervalLifetimes=intervalLifetimeComparison(rows[0].timers,value.timers);expect(value.intervalLifetimes.growth,'Closed-panel repeating timers must not accumulate by creation site/delay; replacement handles are permitted').toEqual([]);}}
  const warmed=samples.slice(3),first=warmed[0];for(const value of warmed){expect(value.canvasCount).toBe(1);expect(value.resources).toBeTruthy();expect(value.timers.intervals).toBeLessThanOrEqual(first.timers.intervals+2);expect(value.timers.timeouts).toBeLessThanOrEqual(first.timers.timeouts+12);for(const field of ['geometries','textures','programs'])expect(value.resources[field]).toBeLessThanOrEqual(first.resources[field]+16);}
  phase='final-draft-reload';await page.reload();await expect(canvas).toHaveAttribute('data-interaction-ready','true');await page.getByRole('button',{name:'Optimization studio',exact:true}).click();await page.getByRole('button',{name:'Motif detection',exact:true}).click();expect(JSON.parse(await page.locator('#solver-input').inputValue())).toEqual(manual);await page.getByRole('button',{name:'Close tool panel',exact:true}).click();await assertNoEditorJournal();
  phase='graphics-fallback';const lost=await canvas.evaluate(node=>{const extension=(node.getContext('webgl2')||node.getContext('webgl'))?.getExtension('WEBGL_lose_context');if(!extension)return false;extension.loseContext();return true;});expect(lost).toBe(true);await expect(page.getByRole('alert').filter({hasText:'Graphics are unavailable'})).toBeVisible();await expect(editor).toHaveValue(expectedSequence);expect(await editor.isEditable()).toBe(true);
  expect((await read()).state.sequence).toBe(expectedSequence);expect((await read()).events.filter(event=>event.type==='edit')).toHaveLength(expectedSaved);expect(scientific).toEqual([]);expect(errors).toEqual([]);
  phase='complete';
  } catch(error){failure=String(error);throw error;} finally {
    if(mixedStarted&&!mixedElapsedMs)mixedElapsedMs=Date.now()-mixedStarted;
    try{await testInfo.attach('mixed-resource-observations',{body:JSON.stringify({phase,failure,complete:phase==='complete',mode:sustained?'sustained':'quick',minimumCycles,cycles,requestedDurationMs,paceMs,mixedElapsedMs,elapsedMs:Date.now()-started,samples,trends:mixedResourceTrends(samples),sourceRequestCount:sourceRequests.length,sourceRequestObservations,sourceRequestObservationLimit:4096,sourceRequestObservationsDropped:Math.max(0,sourceRequests.length-sourceRequestObservations.length),pendingRecoveryHandoff:recoveryHandoff,editRequestCount:editRequests.length,playwrightSockets:sockets,scope:'Finite synthetic workflow; heap trends not GC-normalized; historical count ceilings not implementation capacity; tile occupancy/subscriptions verified only by separate unit tests, not this fixed viewport'},null,2),contentType:'application/json'});}catch(attachmentError){if(!failure)throw attachmentError;console.error('Mixed resource attachment failed; original workload error retained:',String(attachmentError));}finally{await page.evaluate(()=>window.mixedTimerTeardown?.()).catch(()=>{});}
  }
});
