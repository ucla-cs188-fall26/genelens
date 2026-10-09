import {test,expect} from '@playwright/test';
import {applyAction} from '../shared/model.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {validateProjectBundle} from '../shared/import-format.js';
import {decodeEditorDraftSync} from '../shared/editor-draft-codec.js';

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
  await page.addInitScript(({userId,id})=>{
    localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+userId,JSON.stringify({workspaceId:id}));
    const key='biolens:layout:'+userId;if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({layout:'studio',arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));
    const timeout=window.setTimeout.bind(window),interval=window.setInterval.bind(window),clearTimeoutNative=window.clearTimeout.bind(window),clearIntervalNative=window.clearInterval.bind(window),timeouts=new Set(),intervals=new Set();
    window.setTimeout=(callback,delay,...args)=>{let handle;handle=timeout((...values)=>{timeouts.delete(handle);if(typeof callback==='function')callback(...values);else (0,eval)(callback);},delay,...args);timeouts.add(handle);return handle;};
    window.setInterval=(callback,delay,...args)=>{const handle=interval(callback,delay,...args);intervals.add(handle);return handle;};
    window.clearTimeout=handle=>{timeouts.delete(handle);intervals.delete(handle);clearTimeoutNative(handle);};window.clearInterval=handle=>{timeouts.delete(handle);intervals.delete(handle);clearIntervalNative(handle);};
    window.mixedResourceTimers=()=>({timeouts:timeouts.size,intervals:intervals.size});
    // Count actual transport instances in this document, not Playwright close
    // callbacks belonging to an execution context destroyed by reload.
    const NativeWebSocket=window.WebSocket,connections=[],documentEpoch=crypto.randomUUID();let latestPresence=null;
    window.WebSocket=class extends NativeWebSocket{constructor(...args){super(...args);connections.push(this);this.addEventListener('message',event=>{try{const frame=JSON.parse(event.data);if(frame.type==='presence')latestPresence=frame.peers;}catch{}});}};
    window.mixedSocketState=()=>({documentEpoch,connections:connections.map(socket=>({url:socket.url,readyState:socket.readyState})),serverPresence:latestPresence});
  },{userId:user.id,id:work.id});
  let sourceFailed=true,rejectEdit=true;const sourceRequests=[],editRequests=[],errors=[],scientific=[],sockets=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('websocket',socket=>{const record={url:socket.url(),createdAt:Date.now(),closed:false,presence:[]};sockets.push(record);socket.on('close',()=>{record.closed=true;record.closedAt=Date.now();});socket.on('framereceived',event=>{try{const frame=JSON.parse(String(event.payload));if(frame.type==='presence')record.presence.push({time:Date.now(),connectionIds:frame.peers.map(peer=>peer.connectionId)});}catch{}});});
  page.on('request',request=>{if(request.method()==='POST'&&/\/api\/(?:optimize\/|workspaces\/[^/]+\/(?:research\/|train$|generate$|alphafold\/(?:jobs|similarity)$))/.test(new URL(request.url()).pathname))scientific.push(request.url());});
  await page.route('**/api/genome/hg38/chromosomes',route=>route.fulfill({json:[{name:'chrFixture',size:96}]}));
  await page.route('**/api/region?*',route=>{const params=new URL(route.request().url()).searchParams;expect(params.get('genome')).toBe('hg38');expect(params.get('chrom')).toBe('chrFixture');const start=Math.max(0,Math.min(96,Number(params.get('start')))),end=Math.max(start,Math.min(96,Number(params.get('end'))));return route.fulfill({json:{genome:'hg38',chrom:'chrFixture',start,end,sequence:sequence.slice(start,end),source:'UCSC',tracks:[],warnings:[]}});});
  await page.route('**/api/track?*',route=>{const url=new URL(route.request().url());expect(url.searchParams.get('id')).toBe('mixed-source');sourceRequests.push(url.search);return route.fulfill(sourceFailed?{status:503,json:{error:'Injected evidence outage'}}:{json:{id:'mixed-source',status:'ready',features:[{id:'zero',start:8,end:16,value:0}],completeness:{complete:true,returned:1}}});});
  await page.route(`**/api/workspaces/${work.id}/events`,async route=>{const body=route.request().postDataJSON();if(body.type==='edit'){editRequests.push(body);if(rejectEdit){await route.fulfill({status:503,json:{error:'Injected save rejection before persistence'}});return;}}await route.continue();});
  await page.goto('/');const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');const firstDocumentEpoch=await page.evaluate(()=>window.mixedSocketState().documentEpoch);
  const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});await editor.fill(edited);await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();expect((await read()).state.sequence).toBe(sequence);
  await page.reload();await expect(canvas).toHaveAttribute('data-interaction-ready','true');expect(await page.evaluate(()=>window.mixedSocketState().documentEpoch)).not.toBe(firstDocumentEpoch);await expect(editor).toHaveValue(edited);await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();
  rejectEdit=false;await page.getByRole('button',{name:'Retry sync',exact:true}).click();await expect.poll(async()=>(await read()).state.sequence).toBe(edited);await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toHaveCount(0);expect((await read()).events.filter(event=>event.type==='edit')).toHaveLength(1);expect(editRequests.length).toBeGreaterThanOrEqual(2);expect(editRequests.length).toBeLessThanOrEqual(12);expect(new Set(editRequests.map(request=>request.id)).size).toBe(1);
  if(!await page.getByRole('button',{name:'Close workspace controls',exact:true}).isVisible())await page.getByRole('button',{name:'Workspace controls',exact:true}).first().click();
  const coverage=page.locator('summary').filter({hasText:/^Evidence sources and coverage/});await coverage.click();const source=coverage.locator('..').locator('summary').filter({hasText:/^Mixed source/});await expect(source).toContainText(/failed|partial/);await source.click();sourceFailed=false;await source.locator('..').getByRole('button',{name:'Retry this source',exact:true}).click();await expect(source).toContainText('complete');
  let requestBaseline=sourceRequests.length,expectedEdits=editRequests.length,expectedSaved=1,expectedSequence=edited;expect(requestBaseline).toBeLessThanOrEqual(8);
  const socketState=()=>page.evaluate(()=>window.mixedSocketState());
  await testInfo.attach('reload-socket-diagnostics',{body:JSON.stringify({playwright:sockets,currentDocument:await socketState()},null,2),contentType:'application/json'});
  await expect.poll(async()=>(await socketState()).connections.filter(socket=>socket.readyState===1).length).toBe(1);
  // Presence enumerates actual server peer entries, including old-document
  // peers if still alive. This independently detects a genuine reload leak.
  await expect.poll(async()=>(await socketState()).serverPresence?.filter(peer=>peer.user.id===user.id).length).toBe(1);
  const samples=[];const sample=()=>canvas.evaluate(node=>{const detail={point:[0,0,0]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return {timers:window.mixedResourceTimers(),sockets:window.mixedSocketState(),resources:detail.snapshot?.resources,heap:performance.memory?.usedJSHeapSize??null,canvasCount:document.querySelectorAll('.scene canvas').length};});
  // Actually override the linked DNA. Leaving the derived sequence unchanged
  // intentionally keeps that field linked under AUT19, even when pattern changes.
  const manual={sequence:'C'.repeat(96),pattern:'TTAA'};
  const mixedStarted=Date.now(),mixedDeadline=mixedStarted+requestedDurationMs;let cycles=0;
  for(let cycle=0;cycle<minimumCycles||Date.now()<mixedDeadline;cycle++){
    const cycleStarted=Date.now();
    if(cycle>0&&cycle%10===0){
      rejectEdit=true;const next=(expectedSequence[0]==='T'?'G':'T')+expectedSequence.slice(1);await editor.fill(next);await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();expect((await read()).state.sequence).toBe(expectedSequence);
      const retained=await page.evaluate(()=>Object.entries(localStorage).filter(([key])=>key.startsWith('biolens:draft:')).map(([,value])=>value));expect(retained.map(raw=>decodeEditorDraftSync(raw)).some(result=>result.status==='ready'&&result.draft.sequence===next)).toBe(true);
      rejectEdit=false;await page.getByRole('button',{name:'Retry sync',exact:true}).click();await expect.poll(async()=>(await read()).state.sequence).toBe(next);await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toHaveCount(0);expectedSequence=next;const attempts=editRequests.slice(expectedEdits);expect(attempts.length).toBeGreaterThanOrEqual(2);expect(attempts.length).toBeLessThanOrEqual(12);expect(new Set(attempts.map(request=>request.id)).size).toBe(1);expectedEdits=editRequests.length;expectedSaved++;
      if(!await page.getByRole('button',{name:'Close workspace controls',exact:true}).isVisible())await page.getByRole('button',{name:'Workspace controls',exact:true}).first().click();
      if(!await coverage.evaluate(node=>node.parentElement.open))await coverage.click();sourceFailed=true;await coverage.locator('..').getByRole('button',{name:'Retry enabled evidence',exact:true}).click();await expect(source).toContainText(/failed|partial/);if(!await source.evaluate(node=>node.parentElement.open))await source.click();sourceFailed=false;await source.locator('..').getByRole('button',{name:'Retry this source',exact:true}).click();await expect(source).toContainText('complete');expect(sourceRequests.length-requestBaseline).toBeLessThanOrEqual(6);requestBaseline=sourceRequests.length;
    }
    const mode=cycle%2?'Studio':'Immersive';await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:mode,exact:true}).click();await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',mode.toLowerCase());
    await page.getByRole('button',{name:'Optimization studio',exact:true}).click();await page.getByRole('button',{name:'Motif detection',exact:true}).click();if(!cycle){await page.locator('#solver-input').fill(JSON.stringify(manual));await expect(page.getByText(/^Field ownership:/)).toContainText('sequence: user-supplied');}else expect(JSON.parse(await page.locator('#solver-input').inputValue())).toEqual(manual);await page.getByRole('button',{name:'Close tool panel',exact:true}).click();
    await page.getByRole('button',{name:'AlphaFold',exact:true}).click();await expect(page.getByRole('group',{name:/^Workspace job monitoring/})).toBeVisible();await page.getByRole('button',{name:'Close tool panel',exact:true}).click();
    // Pace actual mixed operations rather than padding only the final report.
    // Each cycle still samples after the idle interval, detecting delayed leaks.
    if(paceMs){const remaining=paceMs-(Date.now()-cycleStarted);if(remaining>0)await page.waitForTimeout(remaining);}
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));samples.push({cycle:cycle+1,mixedElapsedMs:Date.now()-mixedStarted,...await sample()});const connectionState=await socketState();expect(connectionState.connections.filter(socket=>socket.readyState===0||socket.readyState===1)).toHaveLength(1);expect(connectionState.connections.filter(socket=>socket.readyState===1)).toHaveLength(1);expect(connectionState.serverPresence.filter(peer=>peer.user.id===user.id)).toHaveLength(1);expect(sourceRequests).toHaveLength(requestBaseline);expect(editRequests).toHaveLength(expectedEdits);cycles=cycle+1;
  }
  const mixedElapsedMs=Date.now()-mixedStarted;expect(cycles).toBeGreaterThanOrEqual(minimumCycles);expect(mixedElapsedMs).toBeGreaterThanOrEqual(requestedDurationMs);
  const warmed=samples.slice(3),first=warmed[0];for(const value of warmed){expect(value.canvasCount).toBe(1);expect(value.resources).toBeTruthy();expect(value.timers.intervals).toBeLessThanOrEqual(first.timers.intervals+2);expect(value.timers.timeouts).toBeLessThanOrEqual(first.timers.timeouts+12);for(const field of ['geometries','textures','programs'])expect(value.resources[field]).toBeLessThanOrEqual(first.resources[field]+16);}
  const lost=await canvas.evaluate(node=>{const extension=(node.getContext('webgl2')||node.getContext('webgl'))?.getExtension('WEBGL_lose_context');if(!extension)return false;extension.loseContext();return true;});expect(lost).toBe(true);await expect(page.getByRole('alert').filter({hasText:'Graphics are unavailable'})).toBeVisible();await expect(editor).toHaveValue(expectedSequence);expect(await editor.isEditable()).toBe(true);
  expect((await read()).state.sequence).toBe(expectedSequence);expect((await read()).events.filter(event=>event.type==='edit')).toHaveLength(expectedSaved);expect(scientific).toEqual([]);expect(errors).toEqual([]);
  await testInfo.attach('mixed-resource-observations',{body:JSON.stringify({mode:sustained?'sustained':'quick',minimumCycles,cycles,requestedDurationMs,paceMs,mixedElapsedMs,elapsedMs:Date.now()-started,samples,sourceRequestCount:sourceRequests.length,editRequestCount:editRequests.length,playwrightSockets:sockets,scope:'Bounded synthetic mixed-workflow acceptance; mixedElapsedMs excludes setup and final context-loss check; not an all-day heap leak certification'},null,2),contentType:'application/json'});
});
