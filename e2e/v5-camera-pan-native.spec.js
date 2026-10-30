import {test,expect} from '@playwright/test';
import {createHash,randomUUID} from 'node:crypto';
import {ACTION_ACK_SHAPE_HEADER,WORKSPACE_SHAPE_HEADER,workspaceJSONShape} from '../server/workspace-json-publication.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';
import {transcriptSummaryPaint} from './helpers/transcript-summary-paint.js';

const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
const hash=value=>createHash('sha256').update(value).digest('hex');
const gene={id:'native-camera-gene',name:'Camera fixture gene',start:4800,end:6200,strand:'+',exons:[{start:4800,end:5100},{start:5800,end:6200}]};
const rowIDs=Array.from({length:6},(_,i)=>'native-camera-late-'+i);

// Real isolated-server fixture. SIMULATED load supplies observations through the
// original server validator. Existing-row track settings are the actual API;
// new arbitrary track IDs are deliberately NOT fabricated via /events.
async function nativeFixture(page,layout){
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED native held camera pan'}}));
 const rows=rowIDs.map((id,i)=>({id,kind:'custom',label:'Late evidence '+i,source:'SIMULATED',features:[{id:id+'-feature',start:5600,end:5700,name:'Late interval '+i}]}));
 const write=async(type,payload)=>{work=(await json(await page.request.post('/api/workspaces/'+work.id+'/events',{data:{id:randomUUID(),revision:work.revision,type,payload}}))).workspace;};
 await write('load',{genome:'custom',chrom:'SIMULATED-native-camera',start:0,sequence:'ACGT'.repeat(3000),source:'SIMULATED',tracks:[{id:'native-camera-genes',kind:'genes',source:'SIMULATED',features:[gene]},...rows]});
 for(const id of rowIDs)await write('overlay',{key:id,enabled:false});
 await write('view',{center:6000,span:4000,sceneLevel:'sequence',geneView:true,dockOpen:false,rotation:0,camera:null});
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,suppressTranscriptLayer:true}));},{actor:user.id,id:work.id,layout});
 return {user,work};
}
async function inspectable(page){
 const fallback=page.getByRole('complementary',{name:'Transcript context fallback',exact:true}),summary=fallback.locator(':scope > details > summary');
 if(await summary.count()&&await summary.isVisible()&&await summary.evaluate(node=>!node.parentElement.open))await summary.click();
 const button=page.getByRole('button',{name:/^Camera fixture gene/}).first(),choice=page.getByRole('combobox',{name:'Inspect current transcript models (1)',exact:true});
 await expect.poll(async()=>await button.count()&&await button.isVisible()&&await button.isEnabled()?'button':await choice.count()&&await choice.isVisible()&&await choice.isEnabled()&&await choice.locator('option').filter({hasText:'Camera fixture gene'}).count()===1?'select':null,{message:'The current supplied gene must remain available to its real transcript inspection control.'}).not.toBeNull();
 return {button,choice};
}

for(const layout of ['studio','immersive'])test(`${layout}: genuine held VIEW ACK and six server track events preserve the live gene pan and reload pose`,async({page},testInfo)=>{
 const {work}=await nativeFixture(page,layout),errors=[],scientific=[],samples=[],trackEvents=[],routeErrors=[];let armed=false,held=null,heldDone=null,releaseGate,buttonDown=false,canvasNode;
 const gate=new Promise(resolve=>releaseGate=resolve),read=()=>page.request.get('/api/workspaces/'+work.id).then(json);
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/\/(?:optimize|research|train|generate)(?:\/|$)/.test(new URL(request.url()).pathname))scientific.push(new URL(request.url()).pathname);});
 const eventURL='**/api/workspaces/'+work.id+'/events';
 await page.route(eventURL,async route=>{
  const request=route.request();if(!armed||request.method()!=='POST'||request.postDataJSON()?.type!=='view')return route.continue();armed=false;
  const pending=(async()=>{const response=await route.fetch();expect(response.ok(),await response.text()).toBeTruthy();const body=await response.body(),packet=JSON.parse(body.toString('utf8')),headers=response.headers();expect(headers[ACTION_ACK_SHAPE_HEADER.toLowerCase()]).toBeTruthy();held={requestId:request.postDataJSON().id,requestRevision:request.postDataJSON().revision,eventRevision:packet.event?.revision,responseKeys:Object.keys(packet).sort(),ownedAction:request.headers()['x-biolens-owned-action']??null,ownedSource:request.headers()['x-biolens-owned-source']??null,bodySHA256:hash(body),bodyBytes:body.length,shapeHeader:headers[ACTION_ACK_SHAPE_HEADER.toLowerCase()],delivered:false};await gate;await route.fulfill({response});held.delivered=true;})();heldDone=pending;
  try{await pending;}catch(error){routeErrors.push(error.message);throw error;}
 });
 const marker=page.getByText(/^Gene span 4,801(?:\u2013|-)6,200 bp/).first();
 const sample=async stage=>{
  const boxes=await marker.evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect(),s=getComputedStyle(node);return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden'?{x:r.x,y:r.y,width:r.width,height:r.height}:null;}).filter(Boolean));
  const diagnostic=await canvasNode.evaluate(node=>{const rect=node.getBoundingClientRect(),detail={point:[0,1.55,.4]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const main=document.querySelector('main.main'),fallback=document.querySelector('.transcript-context-fallback');return{sameCanvas:node.isConnected&&node===document.querySelector('.scene canvas'),canvas:{x:rect.x,y:rect.y,width:rect.width,height:rect.height},camera:detail.snapshot??null,scrollY,transcriptSource:main?.getAttribute('data-transcript-source'),transcriptPreparation:main?.getAttribute('data-transcript-preparation'),fallback:fallback?.textContent??null};});
  const entry={stage,marker:boxes[0]??null,markerCount:boxes.length,...diagnostic};samples.push(entry);return entry;
 };
 const trace=entries=>{for(const entry of entries){expect(entry.sameCanvas,'A held gesture keeps its actual original Canvas.').toBe(true);expect(entry.camera?.position?.every(Number.isFinite),'Existing read-only camera diagnostic must remain available.').toBe(true);}const missing=entries.filter(entry=>!entry.marker);expect(missing,`World-gene source visibility is separate from pose: ${JSON.stringify(missing.map(entry=>({stage:entry.stage,source:entry.transcriptSource,preparation:entry.transcriptPreparation,canvas:entry.canvas,fallback:entry.fallback})))}`).toEqual([]);return entries.map(entry=>entry.marker.y);};
 try{
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('main.main')).toHaveAttribute('data-transcript-source','owned');await expect(page.locator('main.main')).toHaveAttribute('data-transcript-preparation','ready');await expect(marker).toBeVisible();await inspectable(page);await expectWorkspaceSaved(page,layout);canvasNode=await canvas.elementHandle();
  const box=await canvas.boundingBox();expect(box).toBeTruthy();let start;for(const [fx,fy]of[[.68,.62],[.32,.5],[.5,.35]]){const candidate={x:box.x+box.width*fx,y:box.y+box.height*fy};if(candidate.y+215>=box.y+box.height-8)continue;if(await canvas.evaluate((node,p)=>document.elementFromPoint(p.x,p.y)===node,candidate)){start=candidate;break;}}expect(start,'Ordinary right-button contact must reach the actual Canvas, not a transcript control.').toBeTruthy();
  await sample('before-pointer-down');armed=true;await page.mouse.move(start.x,start.y);await page.mouse.down({button:'right'});buttonDown=true;await page.mouse.move(start.x+12,start.y+35,{steps:8});await sample('after-first-pan');await expect.poll(()=>held?.eventRevision??null,{message:'A genuine server VIEW response is fetched/committed before it is held.'}).not.toBeNull();
  await page.mouse.move(start.x+30,start.y+125,{steps:16});await page.mouse.move(start.x+30,start.y+175,{steps:10});await page.waitForTimeout(200);const before=await sample('held-before-metadata');trace([before]);await page.screenshot({path:testInfo.outputPath('native-pan-before-metadata.png')});
  const adding=(async()=>{for(const id of rowIDs){const current=await read(),operationId=randomUUID(),response=await json(await page.request.post('/api/workspaces/'+work.id+'/events',{data:{id:operationId,revision:current.revision,type:'track',payload:{id,pinned:true}}}));expect(response.event).toMatchObject({id:operationId,type:'track',payload:{id,pinned:true}});expect(response.workspace.state.overlays[id]).toBe(true);trackEvents.push({id:operationId,trackId:id,revision:response.event.revision});}})();adding.catch(()=>{});
  const during=[];for(let i=0;i<12;i++){await page.waitForTimeout(40);during.push(await sample('held-metadata-'+i));}await adding;expect(trackEvents).toHaveLength(6);expect(held.delivered).toBe(false);const delivered=page.waitForResponse(response=>response.request().method()==='POST'&&new URL(response.url()).pathname===`/api/workspaces/${work.id}/events`&&response.request().postDataJSON()?.id===held.requestId);releaseGate();await heldDone;const actualAck=await delivered;held.deliveredBodySHA256=hash(await actualAck.body());expect(held.deliveredBodySHA256).toBe(held.bodySHA256);
  const positions=[];for(let i=0;i<12;i++){await page.waitForTimeout(40);positions.push(await sample('held-after-ack-'+i));}
  const stationary=trace([...during,...positions]);expect(Math.max(...stationary.map(y=>Math.abs(y-before.marker.y))),'Stationary held pan retains live pose through real metadata and the older ACK.').toBeLessThan(3);await page.screenshot({path:testInfo.outputPath('native-pan-after-ack.png')});
  const moved=[positions.at(-1)];for(let i=1;i<=8;i++){await page.mouse.move(start.x+30+i*2,start.y+175+i*5);await page.waitForTimeout(40);moved.push(await sample('continued-'+i));}const movedY=trace(moved);await page.mouse.up({button:'right'});buttonDown=false;expect(movedY.at(-1)-movedY[0]).toBeGreaterThan(15);expect(movedY.slice(1).every((y,i)=>y>=movedY[i]-1),'Downward diagonal pan must not jump upward between frames.').toBe(true);
  await expectWorkspaceSaved(page,layout);await inspectable(page);const saved=await read();expect(saved.state.view.camera.target.every(Number.isFinite)).toBe(true);expect(saved.state.view.camera.position.every(Number.isFinite)).toBe(true);for(const key of ['sequence','reference','sequenceRevision','annotations','freeformAnnotations'])expect(saved.state[key]).toEqual(work.state[key]);expect(saved.state.tracks.find(track=>track.id==='native-camera-genes').features).toEqual(work.state.tracks.find(track=>track.id==='native-camera-genes').features);expect(saved.events.filter(event=>event.type==='track'&&rowIDs.includes(event.payload.id)).map(event=>event.id)).toEqual(trackEvents.map(event=>event.id));
  const savedPosition=await marker.boundingBox();await page.screenshot({path:testInfo.outputPath('native-pan-before-reload.png')});await page.reload();await expect(page.locator('.scene canvas').first()).toHaveAttribute('data-interaction-ready','true');await expect(marker).toBeVisible();await expect.poll(async()=>{const box=await marker.evaluateAll(nodes=>{const r=nodes[0]?.getBoundingClientRect();return r&&r.width>0&&r.height>0?{y:r.y}:null;});return box?Math.abs(box.y-savedPosition.y):Infinity;},{message:'The final released physical pose survives a real saved-workspace reload.'}).toBeLessThan(3);await page.screenshot({path:testInfo.outputPath('native-pan-after-reload.png')});
  const controls=await inspectable(page);if(await controls.button.count()&&await controls.button.isVisible())await controls.button.click();else{const option=controls.choice.locator('option').filter({hasText:'Camera fixture gene'});await controls.choice.selectOption(await option.getAttribute('value'));}await expect(page.locator('.inspector.open')).toContainText('Camera fixture gene');
  expect((await json(await page.request.get('/api/workspaces/'+work.id+'/computation-policies'))).runs).toEqual([]);expect(scientific).toEqual([]);expect(routeErrors).toEqual([]);expect(errors).toEqual([]);
 }finally{
  if(buttonDown&&!page.isClosed())await page.mouse.up({button:'right'});releaseGate();if(heldDone)await heldDone.catch(()=>{});await page.unroute(eventURL);await canvasNode?.dispose();await testInfo.attach('native-held-camera-pan-attribution',{body:JSON.stringify({layout,workspaceId:work.id,held,trackEvents,samples,errors,routeErrors,scientific,qualification:'Real guest/workspace/load/overlay/track/events and real websocket source; only one genuine route.fetch VIEW response is delayed and then fulfilled unchanged. Supplied SIMULATED gene and six predeclared disabled rows enabled via actual metadata events; no fabricated ACK/body/header, forced UI, deadline/retry/concurrency changes or optimizer job. World marker continuity and original3px/15px/monotonic/reload gates retained; null source visibility is explicitly distinct from camera matrices/canvas layout. Native execution pending until root lease.'},null,2),contentType:'application/json'});
 }
});

for(const layout of ['studio','immersive'])test(`${layout}: a genuine failed saved refresh keeps transcript controls and explicit Retry accessible`,async({page},testInfo)=>{
 await page.setViewportSize({width:300,height:700});const {work}=await nativeFixture(page,layout);
 await page.goto('/');const canvas=page.locator('.scene canvas').first(),fallback=page.getByRole('complementary',{name:'Transcript context fallback',exact:true});await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect(fallback).toBeVisible();await expectWorkspaceSaved(page,layout);
 const original=await canvas.elementHandle(),before=await canvas.boundingBox(),path='/api/workspaces/'+work.id,readMatch=url=>[path,path+'/event'].includes(new URL(url).pathname);let failReads=true,failedReads=0,failedEventReads=0;
 await page.route(readMatch,async route=>{if(route.request().method()==='GET'&&failReads){failedReads++;const event=new URL(route.request().url()).pathname===path+'/event';if(event)failedEventReads++;const body=JSON.stringify({error:'SIMULATED upstream read unavailable'});return route.fulfill({status:503,body,contentType:'application/json',headers:{[event?ACTION_ACK_SHAPE_HEADER:WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(body))}});}return route.continue();});
 await original.evaluate(canvas=>{const receipt={samples:[],stopped:false,overflow:false};window.savedRefreshViewportReceipt=receipt;const frame=()=>{if(receipt.stopped)return;if(receipt.samples.length===600){receipt.overflow=true;return;}const r=canvas.getBoundingClientRect();receipt.samples.push({x:r.x,y:r.y,width:r.width,height:r.height,connected:canvas.isConnected,error:!!document.querySelector('.saved-workspace-read-status [role="alert"]')});requestAnimationFrame(frame);};requestAnimationFrame(frame);});
 let frames;
 try{
  // Fail the actual owned event GET as well as its full saved-head recovery.
  // Successful event GETs correctly avoid a full saved-workspace refresh.
  const current=await json(await page.request.get(path));await json(await page.request.post(path+'/events',{data:{id:randomUUID(),revision:current.revision,type:'overlay',payload:{key:rowIDs[0],enabled:true}}}));
  const status=page.getByRole('region',{name:'Saved workspace read status',exact:true});await expect(status.getByRole('alert')).toContainText('SIMULATED upstream read unavailable');await expect(status.getByRole('button',{name:'Retry saved workspace',exact:true})).toBeEnabled();expect(failedReads).toBeGreaterThan(0);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const summary=fallback.locator('details > summary').first();
  await test.step('Open transcript controls beside a persistent read error',()=>summary.click());
  await expect(fallback.getByRole('combobox',{name:'Inspect current transcript models (1)',exact:true})).toBeVisible();
  await page.screenshot({path:testInfo.outputPath('transcript-and-real-read-error.png')});
  const paint=await transcriptSummaryPaint(summary),viewport=page.viewportSize();
  await testInfo.attach('transcript-summary-paint',{body:JSON.stringify({layout,...paint}),contentType:'application/json'});
  expect(paint.glyphs.length).toBeGreaterThan(0);expect(paint.toasts.length).toBeGreaterThan(0);
  for(const toast of paint.toasts){
   expect(toast.after).toEqual(toast.before);expect(toast.restoredPointerEvents).toBe(toast.originalPointerEvents);
   expect(toast.paint.opacity).toBe('1');expect(toast.paint.visibility).toBe('visible');
   expect(toast.before.x).toBeGreaterThanOrEqual(0);expect(toast.before.y).toBeGreaterThanOrEqual(0);
   expect(toast.before.x+toast.before.width).toBeLessThanOrEqual(viewport.width);expect(toast.before.y+toast.before.height).toBeLessThanOrEqual(viewport.height);
  }
  expect(paint.covered,'The persistent error toast must not paint over the transcript summary text.').toEqual([]);
  const information=await transcriptSummaryPaint(page.locator('.scene-view-information > summary').first());
  await testInfo.attach('view-information-paint',{body:JSON.stringify({layout,...information}),contentType:'application/json'});
  expect(information.glyphs.length).toBeGreaterThan(0);expect(information.covered,'Moving the error must also preserve the View information control text.').toEqual([]);
  await page.getByRole('button',{name:'Dismiss error',exact:true}).click();
  await expect(page.locator('.toast.error')).toHaveCount(0);await expect(status.getByRole('alert')).toContainText('SIMULATED upstream read unavailable');
  await test.step('Close transcript controls beside a persistent read error',()=>summary.click());
  failReads=false;await status.getByRole('button',{name:'Retry saved workspace',exact:true}).click();await expect(status).toHaveCount(0);await expect(page.locator('main.main')).toHaveAttribute('data-transcript-preparation','ready');
  frames=await page.evaluate(()=>{window.savedRefreshViewportReceipt.stopped=true;return window.savedRefreshViewportReceipt;});await testInfo.attach('saved-refresh-every-frame',{body:JSON.stringify({layout,before,...frames}),contentType:'application/json'});expect(frames.overflow).toBe(false);expect(frames.samples.some(sample=>sample.error)).toBe(true);expect(frames.samples.some(sample=>!sample.error)).toBe(true);for(const sample of frames.samples){expect(sample.connected).toBe(true);for(const key of ['x','y','width','height'])expect(Math.abs(sample[key]-before[key]),`Persistent read feedback moved Canvas ${key}`).toBeLessThan(.5);}
  const after=await canvas.boundingBox();for(const key of ['x','y','width','height'])expect(Math.abs(after[key]-before[key])).toBeLessThan(.5);expect(await canvas.evaluate((node,old)=>node===old&&node.isConnected,original)).toBe(true);const final=await json(await page.request.get(path));expect(final.name).toBe(work.name);expect(final.state.overlays[rowIDs[0]]).toBe(true);for(const key of ['sequence','reference','tracks','annotations'])expect(final.state[key]).toEqual(work.state[key]);await testInfo.attach('saved-refresh-error-retry',{body:JSON.stringify({layout,failedReads,before,after,sameCanvas:true}),contentType:'application/json'});
 }finally{if(!page.isClosed())await page.evaluate(()=>{if(window.savedRefreshViewportReceipt)window.savedRefreshViewportReceipt.stopped=true;}).catch(()=>{});await testInfo.attach('saved-refresh-fault-path',{body:JSON.stringify({layout,failedReads,failedEventReads}),contentType:'application/json'});await page.unroute(readMatch);await original.dispose();}
});

for(const layout of ['studio','immersive'])test(`${layout}: transcript fallback appearance and removal preserve the actual viewport bounds`,async({page},testInfo)=>{
 // A real narrow viewport exercises the crowded-space fallback independently
 // of camera gestures; normal desktop space can correctly keep controls in 3D.
 await page.setViewportSize({width:300,height:700});
 const {work}=await nativeFixture(page,layout),errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');const canvas=page.locator('.scene canvas').first(),fallback=page.getByRole('complementary',{name:'Transcript context fallback',exact:true});
 await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('main.main')).toHaveAttribute('data-transcript-preparation','ready');await expect(fallback).toBeVisible();
 const node=await canvas.elementHandle();
 await node.evaluate(canvas=>{const bounds=()=>{const r=canvas.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};const receipt={baseline:bounds(),samples:[],stopped:false,overflow:false};window.transcriptViewportReceipt=receipt;const frame=()=>{if(receipt.stopped)return;if(receipt.samples.length===600){receipt.overflow=true;return;}receipt.samples.push({bounds:bounds(),connected:canvas.isConnected,reportPresent:!!document.querySelector('.transcript-context-fallback'),preparation:document.querySelector('main.main')?.getAttribute('data-transcript-preparation')});requestAnimationFrame(frame);};requestAnimationFrame(frame);});
 try{
  for(const enabled of [false,true]){
   const current=await json(await page.request.get('/api/workspaces/'+work.id));await json(await page.request.post('/api/workspaces/'+work.id+'/events',{data:{id:randomUUID(),revision:current.revision,type:'overlay',payload:{key:'native-camera-genes',enabled}}}));
   await expect(page.locator('main.main')).toHaveAttribute('data-transcript-preparation','ready');if(enabled)await expect(fallback).toBeVisible();else await expect(fallback).toHaveCount(0);
  }
  await testInfo.attach('transcript-viewport-before-disclosure',{body:JSON.stringify(await page.evaluate(()=>window.transcriptViewportReceipt)),contentType:'application/json'});
  const disclosure=fallback.locator('details').first(),summary=disclosure.locator(':scope > summary');await expect(disclosure).not.toHaveAttribute('open','');await test.step('Expand the actual transcript disclosure',()=>summary.click());const chooser=fallback.getByRole('combobox',{name:'Inspect current transcript models (1)',exact:true});await expect(chooser).toBeVisible();await expect(chooser).toBeEnabled();await page.screenshot({path:testInfo.outputPath('transcript-viewport-expanded.png')});await test.step('Close the actual transcript disclosure',()=>summary.click());await expect(chooser).not.toBeVisible();
  const receipt=await page.evaluate(()=>{window.transcriptViewportReceipt.stopped=true;return window.transcriptViewportReceipt;});
  await testInfo.attach('transcript-viewport-bounds',{body:JSON.stringify({layout,...receipt}),contentType:'application/json'});await page.screenshot({path:testInfo.outputPath('transcript-viewport-restored.png')});expect(receipt.overflow).toBe(false);expect(receipt.samples.some(sample=>!sample.reportPresent)).toBe(true);expect(receipt.samples.some(sample=>sample.reportPresent)).toBe(true);
  for(const sample of receipt.samples){expect(sample.connected).toBe(true);for(const key of ['x','y','width','height'])expect(Math.abs(sample.bounds[key]-receipt.baseline[key]),`${layout} actual Canvas ${key} changed when transcript report changed`).toBeLessThan(.5);}
  const final=await json(await page.request.get('/api/workspaces/'+work.id));for(const key of ['sequence','reference','tracks','annotations','freeformAnnotations'])expect(final.state[key]).toEqual(work.state[key]);expect(errors).toEqual([]);
  await summary.click();await chooser.selectOption('0');await expect(page.locator('.inspector.open')).toContainText('Camera fixture gene');
 }finally{if(!page.isClosed())await page.evaluate(()=>{if(window.transcriptViewportReceipt)window.transcriptViewportReceipt.stopped=true;}).catch(()=>{});await node.dispose();}
});
