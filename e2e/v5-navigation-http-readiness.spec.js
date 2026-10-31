import {startTimelineCapture} from './helpers/timeline-capture.js';
import os from 'node:os';
import {installNavigationInputObservation,summarizeNavigationInput} from './helpers/navigation-input-observation.js';
import {startLongFrameCapture} from './helpers/long-frame-capture.js';
import {chooseNavigationInput} from './helpers/navigation-input-profile.js';
import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {inspectSequencePoint,sequenceScreenPoint} from './helpers/visible-sequence-contact.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
const percentile=(values,p)=>[...values].sort((a,b)=>a-b)[Math.ceil(values.length*p)-1];
const frames=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
// Real guest/workspace/event HTTP and original reference HTTP/provider route.
// No routing/mocks/cache clear/prewarm or synthetic scientific results. Initial
// 100kb view is the mandatory containment precondition; measured adjacent bases
// beyond its edge must not have been requested before the first measured pan.
// Current hardware/renderer observations are retained, not Mac/AT certification.
for(const layout of ['studio','immersive'])test(`${layout}: actual HTTP adjacent cold bytes and contained warm pans retain original local timing budgets`,async({page},testInfo)=>{
 if(process.env.BIOLENS_TIMELINE_TRACE==='1'&&process.env.BIOLENS_NAVIGATION_CPU_DIAGNOSTIC==='1')throw Error('Navigation CPU and timeline diagnostics must run separately.');
 const hardware={platform:os.platform(),release:os.release(),arch:os.arch(),cpu:os.cpus()[0]?.model,logicalProcessors:os.cpus().length,totalMemoryBytes:os.totalmem(),browser:testInfo.project.name,viewport:testInfo.project.use.viewport??null};
 await page.addInitScript(installNavigationInputObservation);
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED local navigation timing source'}}));
 const boundary=10000000+(crypto.getRandomValues(new Uint32Array(1))[0]%40)*100000;
 for(const [type,payload]of [['load',{genome:'hg38',chrom:'chr11',start:0,sequence:'',source:'UCSC',overview:true,tracks:[]}],['view',{center:boundary-50000,span:100000,sceneLevel:'sequence',geneView:false,dockOpen:false,rotation:0,camera:null}]])work=(await json(await page.request.post('/api/workspaces/'+work.id+'/events',{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout});
 const requests=[],errors=[],scientificPosts=[],readinessProbes=[];let overflow=false,renderer=null,cold=null,warm=[],boundaryPan=null,inputObservation=null,inputSummary=null,longFrames=null,longFrameResult=null,timeline=null,timelineResult=null;
 page.on('request',request=>{const url=new URL(request.url());if(url.pathname==='/api/region'){if(requests.length>=64)overflow=true;else requests.push({start:Number(url.searchParams.get('start')),end:Number(url.searchParams.get('end')),tracks:url.searchParams.get('tracks'),purpose:url.searchParams.get('purpose'),at:Date.now()});}if(request.method()==='POST'&&/\/(?:optimize|research|train|generate)(?:\/|$)/.test(url.pathname)){if(scientificPosts.length>=8)overflow=true;else scientificPosts.push(url.pathname);}});
 page.on('pageerror',error=>{if(errors.length>=16)overflow=true;else errors.push((error.stack||error.message).slice(0,2000));});
 const dna=()=>requests.filter(row=>row.tracks==='false'&&row.purpose==='visible-sequence');
 const snapshot=async(exportRecord=false)=>{await invokeWorkspaceCommand(page,'Workspace save and synchronization status');const dialog=page.getByRole('dialog',{name:'Workspace save and synchronization status',exact:true});await dialog.getByText('Local loading diagnostics',{exact:true}).click();await dialog.getByRole('button',{name:'Update local samples',exact:true}).click();const value=JSON.parse(await dialog.getByLabel('Local loading diagnostic samples',{exact:true}).innerText());if(exportRecord){const waiting=page.waitForEvent('download');await dialog.getByRole('button',{name:'Export local diagnostics (JSON)',exact:true}).click();const downloaded=await waiting;expect(downloaded.suggestedFilename()).toBe('biolens-loading-diagnostics.json');const path=testInfo.outputPath('actual-local-navigation-diagnostics.json');await downloaded.saveAs(path);const bytes=await readFile(path,'utf8'),original=JSON.parse(bytes);expect(original.status).toBe('ready');expect(original.samples.at(-1).stages).toEqual(value.samples.at(-1).stages);for(const privateValue of [user.id,work.id])expect(bytes).not.toContain(privateValue);for(const sample of original.samples)expect(Object.keys(sample.segments).sort()).toEqual(['cache','device','intervalSize','lodFrom','lodTo','network','source'].sort());await testInfo.attach('actual-local-diagnostics-download',{path,contentType:'application/json'});}await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(dialog).toHaveCount(0);return value;};
 const readyPick=async()=>{
  const canvas=page.locator('.scene canvas'),originalProbe=await inspectSequencePoint(canvas,[0,0,2.2]);let declaredProbe=null,actualProbe=null,ready=false,attempts=0;
  try{await expect.poll(async()=>{attempts++;const model=await canvas.evaluate(node=>{const detail={point:[0,0,2.2],inspectSequenceSamples:true};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return detail.snapshot;});
   for(const sample of model?.sequenceSamples?.samples??[]){if(sample.isCurrent!==true||!Number.isInteger(sample.instanceId))continue;declaredProbe=sample;actualProbe=await inspectSequencePoint(canvas,sample.point);if(actualProbe?.geometry?.hits.some(hit=>hit.genomicTarget==='sequence'&&hit.uuid===sample.uuid&&hit.instanceId===sample.instanceId)){ready=true;return true;}}return false;
  }).toBe(true);await frames(page);}finally{if(readinessProbes.length<32)readinessProbes.push({originalProbe,declaredProbe,actualProbe,ready,attempts});else overflow=true;}
 };
 const pan=async key=>{const viewer=page.getByRole('region',{name:'3D genome viewport',exact:true});await viewer.focus();await page.evaluate(()=>globalThis.navigationInputObservation.begin());await page.keyboard.press(key);await frames(page);await page.evaluate(()=>globalThis.navigationInputObservation.end());};
 try{
  const initialRead=page.waitForResponse(response=>{const url=new URL(response.url());return url.pathname==='/api/region'&&url.searchParams.get('tracks')==='false'&&url.searchParams.get('purpose')==='visible-sequence'&&Number(url.searchParams.get('start'))===boundary-100000&&Number(url.searchParams.get('end'))===boundary;});
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect.poll(()=>dna().some(row=>row.start<=boundary-100000&&row.end>=boundary)).toBe(true);
  const initialResponse=await initialRead;expect(initialResponse.ok()).toBe(true);await initialResponse.finished();await frames(page);
  renderer=await canvas.evaluate(node=>{const gl=node.getContext('webgl2'),extension=gl?.getExtension('WEBGL_debug_renderer_info');return {renderer:gl?(extension?gl.getParameter(extension.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)):null,version:gl?.getParameter(gl.VERSION),userAgent:navigator.userAgent,viewport:{width:innerWidth,height:innerHeight}};});
  await chooseNavigationInput(page,'mouse');
  await invokeWorkspaceCommand(page,'Select DNA in 3D');
  // Native wheel contacts remain anchored just INSIDE the original right edge,
  // so this containment setup cannot warm the later adjacent missing bases.
  for(let i=0;i<18;i++){const point=await inspectSequencePoint(canvas,[11-44/100000,0,0]),screen=await sequenceScreenPoint(canvas,point);await page.mouse.move(screen.x,screen.y);await page.mouse.wheel(0,-250);await frames(page);}
  await readyPick();expect(dna().every(row=>row.end<=boundary)).toBe(true);expect(dna()).toHaveLength(1);
  // The original18 admitted wheel deltas determine span exactly; wait for their
  // actual durable VIEW ACK before using server coordinates for the next drag.
  const expectedSpan=100000*Math.exp(-250*.0018*18);
  await expect.poll(async()=>(await json(await page.request.get('/api/workspaces/'+work.id))).state.view.span).toBeCloseTo(expectedSpan,6);
  // Pixel-rounded wheel contacts do not preserve an exact two-base edge anchor.
  // Read the real acknowledged view and all actually requested DNA coverage.
  // One captured native right-drag crosses its far edge; ordinary prefetch is
  // preserved. This gesture creates its own missing foreground interval.
  const current=await json(await page.request.get('/api/workspaces/'+work.id)),view=current.state.view;
  expect(view.span).toBeGreaterThan(0);expect(view.center+view.span/2).toBeLessThanOrEqual(boundary);
  const coveredEnd=Math.max(boundary,...requests.filter(row=>row.tracks==='false').map(row=>row.end));
  const targetRight=coveredEnd+view.span*.2,delta=targetRight-(view.center+view.span/2);
  const contact=await sequenceScreenPoint(canvas,await inspectSequencePoint(canvas,readinessProbes.at(-1).declaredProbe.point));
  const origin=await inspectSequencePoint(canvas,[0,0,0]),unit=await inspectSequencePoint(canvas,[1,0,0]),box=await canvas.boundingBox();
  const pixelsPerWorld=(unit.projected[0]-origin.projected[0])*box.width/2;expect(pixelsPerWorld).toBeGreaterThan(0);
  const end={x:contact.x-delta*22/view.span*pixelsPerWorld,y:contact.y};
  boundaryPan={before:{center:view.center,span:view.span,right:view.center+view.span/2},coveredEnd,targetRight,delta,contact,end,requestsBefore:requests.length};
  const before=dna().length;
  const arrived=page.waitForResponse(response=>{const url=new URL(response.url());return url.pathname==='/api/region'&&url.searchParams.get('tracks')==='false'&&url.searchParams.get('purpose')==='visible-sequence'&&Number(url.searchParams.get('end'))>coveredEnd;});
  await page.mouse.move(contact.x,contact.y);await page.mouse.down({button:'right'});await page.mouse.move(end.x,end.y);await page.mouse.up({button:'right'});await frames(page);const afterGesture=await json(await page.request.get('/api/workspaces/'+work.id));boundaryPan.afterGestureSavedView={center:afterGesture.state.view.center,span:afterGesture.state.view.span,camera:afterGesture.state.view.camera};const afterCamera=await inspectSequencePoint(canvas,[0,0,0]);boundaryPan.afterGestureCamera={position:afterCamera.position,target:afterCamera.target};const response=await arrived;expect(response.ok()).toBe(true);await response.finished();await readyPick();expect(dna().length).toBeGreaterThan(before);
  const captured=await snapshot();expect(captured.status).toBe('ready');cold=captured.samples.at(-1);expect(cold.segments.cache).toBe('cold');expect(cold.stages['exact-bases']).not.toBeNull();expect(cold.stages['base-picking-ready']).not.toBeNull();expect(cold.requiredReference?.winningRecordingComplete).toBe(true);const network=cold.requiredReference.winningWindows.network;expect(network).not.toBeNull();expect(cold.stages['exact-bases']).toBeGreaterThanOrEqual(network.end);expect(cold.stages['exact-bases']-network.end).toBeLessThanOrEqual(100);
  let lastIntentCount=captured.counters.intents;expect(captured.recordingComplete).toBe(true);const warmRequests=dna().length;longFrames=await startLongFrameCapture(page,testInfo,{enabled:true});if(process.env.BIOLENS_TIMELINE_TRACE==='1'){timeline=await startTimelineCapture(page,testInfo);await page.evaluate(()=>globalThis.navigationInputObservation.enableTrace());}let cpuSession=null;if(process.env.BIOLENS_NAVIGATION_CPU_DIAGNOSTIC==='1'){cpuSession=await page.context().newCDPSession(page);await cpuSession.send('Profiler.enable');await cpuSession.send('Profiler.start');}
  for(let i=0;i<12;i++){await pan(i%2?'ArrowRight':'ArrowLeft');await readyPick();const current=await snapshot(i===11),sample=current.samples.at(-1);expect(current.recordingComplete).toBe(true);expect(current.counters.intents).toBeGreaterThan(lastIntentCount);lastIntentCount=current.counters.intents;expect(sample.segments.cache).toBe('warm');expect(sample.stages['exact-bases']).not.toBeNull();expect(sample.stages['base-picking-ready']).not.toBeNull();expect(sample.stages['critical-frame-end']).not.toBeNull();warm.push(sample);expect(dna().length).toBe(warmRequests);}
  if(cpuSession){const {profile}=await cpuSession.send('Profiler.stop');await cpuSession.detach();await testInfo.attach('diagnostic-warm-pan-cpu-profile',{body:JSON.stringify(profile),contentType:'application/json'});}
  if(timeline){timelineResult=await timeline.stop();}
  inputObservation=await page.evaluate(()=>globalThis.navigationInputObservation.finish());inputSummary=summarizeNavigationInput(inputObservation);longFrameResult=await longFrames.stop();
  expect(inputObservation.operations).toHaveLength(12);expect(inputSummary.rows.every(row=>row.trustedEvent)).toBe(true);
  if(inputSummary.complete)expect(inputSummary.p95).toBeLessThanOrEqual(50);else testInfo.annotations.push({type:'input-p95-unverified',description:'Browser Event Timing did not report all12 trusted warm operations; missing/censored values are not zero.'});
  expect(warm.every(value=>Number.isFinite(value.durations.firstExactBases))).toBe(true);expect(percentile(warm.map(value=>value.durations.firstExactBases),.95)).toBeLessThanOrEqual(150);
  expect(warm.every(value=>Number.isFinite(value.durations.criticalFrame))).toBe(true);expect(percentile(warm.map(value=>value.durations.criticalFrame),.95)).toBeLessThanOrEqual(50);
  expect(percentile(warm.map(value=>value.durations.basePicking),.95)).toBeLessThanOrEqual(150);expect(percentile(warm.map(value=>value.stages['critical-frame-end']),.95)).toBeLessThanOrEqual(50);
  const saved=await json(await page.request.get('/api/workspaces/'+work.id));for(const field of ['sequence','reference','sequenceRevision','annotations','tracks'])expect(saved.state[field]).toEqual(work.state[field]);expect(scientificPosts).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{if(timeline&&!timelineResult)timelineResult=await timeline.stop(true);if(longFrames&&!longFrameResult)longFrameResult=await longFrames.stop(true);await testInfo.attach('actual-http-navigation-budget-observations',{body:JSON.stringify({hardware,layout,boundary,renderer,inputObservation,inputSummary,longFrameResult,timelineMetadata:timeline?.metadata??null,budgets:{inputP95Ms:50,warmExactP95Ms:150,bytesToExactP95Ms:100,criticalFrameP95Ms:50,pickP95Ms:150},samplePlan:{cold:1,warm:12,coldQualification:'Single boundary crossing is a finite observation, not a population p95 certification.',longTasks:'Observed navigation-time tasks are candidates, not automatic app-origin attribution. Inspect script attribution before making an application blocking claim.'},requests,errors,scientificPosts,overflow,cold,warm,readinessProbes,boundaryPan,qualification:'Real current App/reference HTTP; upstream latency separate. Readiness probes retain the original failed center ray and require a declared current rendered half-bond UUID/instance physical hit. No synthetic source/transport, prewarm, budget changes or claim of Mac/AT/moderated usability. Observed long tasks are noncausal/lower-bound; absence is not app-origin attribution proof.'},null,2),contentType:'application/json'});}
});
