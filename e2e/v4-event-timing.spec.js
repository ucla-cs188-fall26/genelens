import {test, expect} from '@playwright/test';
import {createHash} from 'node:crypto';
import {benchmarkOrientation} from './helpers/benchmark-orientation.js';
import {benchmarkEditorReplacement} from './helpers/benchmark-editor-target.js';
import {initialState, applyAction} from '../shared/model.js';
import {startTimelineCapture,validateCompositorCapture} from './helpers/timeline-capture.js';
import {prepareInputPhaseCapture,assertIsolatedPhaseCapture} from './helpers/input-phase-capture.js';
import {benchmarkAcknowledgmentMode,createBenchmarkAcknowledgments,benchmarkProtocolFailures} from './helpers/benchmark-acknowledgment.js';

test('AUT42 trusted discrete interactions: Event Timing rendering-update observations', async ({page, browser}, testInfo) => {
  test.setTimeout(240000);
  assertIsolatedPhaseCapture(process.env);
  validateCompositorCapture(process.env);
  const acknowledgmentMode=benchmarkAcknowledgmentMode(process.env);
  const orientation=benchmarkOrientation(process.env);
  const user = {guest:false,id:'event-timing', name:'Synthetic timing', color:'#66dfb1'};
  const tracks = [{id:'genes', kind:'genes', label:'Synthetic genes', features:Array.from({length:400}, (_,i)=>({start:i*240,end:i*240+200,name:`gene-${i}`}))}, {id:'signal',kind:'acetylation',type:'wig',label:'Synthetic signal',features:Array.from({length:2000},(_,i)=>({start:i*50,end:i*50+40,value:i%19}))}];
  const state = applyAction(initialState(), {id:'seed',type:'load',payload:{genome:'custom',chrom:'event-timing',start:0,sequence:'ACGT'.repeat(25000),source:'SIMULATED',tracks}});
  state.view = {...state.view, span:200, center:100, sceneLevel:'sequence', dockOpen:true};
  if(orientation.strand==='-')state.view.strand='-';
  const work = {id:'timing-work',owner:user.id,name:'Event Timing fixture',state,initial:structuredClone(state),events:[],revision:0,members:[user]};
  const acknowledgments=createBenchmarkAcknowledgments(acknowledgmentMode,work,user);
  const hash = value => createHash('sha256').update(value).digest('hex');
  const fixtureIdentity = {sequence:hash(state.sequence),tracks:hash(JSON.stringify(tracks)),initialState:hash(JSON.stringify(state))};
  const unexpected = [], errors = []; let scientific = 0;
  page.on('pageerror', error => errors.push(error.message));
  const phaseCapture=await prepareInputPhaseCapture(page,testInfo,{enabled:process.env.BIOLENS_PHASE_TRACE==='1'});
  try {
  await page.addInitScript(() => {
    localStorage.setItem('biolens:hints-dismissed','1');
    localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:true,collection:'jaspar-core-vertebrates-2026',orfs:false,guides:false,primers:false}));
    const timing = window.eventTimingBench = {entries:[],operations:[],active:null,supported:PerformanceObserver.supportedEntryTypes.includes('event'),observerError:null};
    const collect = entries => timing.entries.push(...entries.map(e=>({name:e.name,startTime:e.startTime,duration:e.duration,processingStart:e.processingStart,processingEnd:e.processingEnd,interactionId:e.interactionId})));
    if(timing.supported) try { timing.observer = new PerformanceObserver(list=>collect(list.getEntries())); timing.observer.observe({type:'event',durationThreshold:16}); } catch(error) { timing.observerError=String(error); }
    timing.flush = () => { if(timing.observer) collect(timing.observer.takeRecords()); };
    for(const name of ['keydown','keyup','click']) document.addEventListener(name,event=>{
      const op=timing.active;
      if(!op || event.type!==op.eventName || !event.target.closest(op.selector)) return;
      op.events.push({name:event.type,startTime:event.timeStamp,trusted:event.isTrusted,key:event.key??null});
      if(timing.traceEnabled)performance.mark(`biolens-operation:${op.id}:trusted-event`,{detail:{eventTime:event.timeStamp,now:performance.now(),trusted:event.isTrusted}});
    },true);
  });
  await page.route('**/api/**',async route=>{
    const request=route.request(),path=new URL(request.url()).pathname,method=request.method();let data;
    if(method==='GET'&&path==='/api/auth/me') data={user};
    else if(method==='GET'&&path==='/api/organisms') data=[];
    else if(method==='GET'&&path==='/api/workspaces') data=[work];
    else if(method==='GET'&&path===`/api/workspaces/${work.id}`){acknowledgments.workspaceRead();data=work;}
    else if(method==='GET'&&path.endsWith('/computation-policies')) data={policies:[],runs:[]};
    else if(method==='GET'&&(/\/models$|\/alphafold\/|\/search|\/chromosomes$/.test(path))) data=[];
    else if(method==='POST'&&path===`/api/workspaces/${work.id}/events`)return route.fulfill(acknowledgments.respond(request.postDataJSON()));
    else { unexpected.push(`${method} ${path}`);if(method==='POST')scientific++;await route.fulfill({status:400,json:{error:'Unexpected benchmark request'}});return; }
    await route.fulfill({json:data});
  });
  await page.goto('/');
  await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();
  await page.getByRole('button',{name:'Automatic local context',exact:true}).click();
  const panel=page.getByRole('region',{name:'Automatic local analysis'});
  await expect(panel.locator('[role=status]').first()).toContainText('ready');

  // Slow trusted calibration click verifies observer delivery, never included in
  // application timings. No synthetic dispatch is used in measured operations.
  async function calibrate(label) {
    await page.evaluate(label=>{const b=document.createElement('button');b.id='event-timing-calibration';b.textContent=label;b.style='position:fixed;left:10px;top:10px;z-index:2147483647';b.onclick=()=>{const end=performance.now()+40;while(performance.now()<end){}b.textContent='done';};document.body.append(b);window.eventTimingBench.calibrationStart=performance.now();},label);
    await page.locator('#event-timing-calibration').click();
    await page.waitForTimeout(250);
    const result=await page.evaluate(()=>{const b=window.eventTimingBench;b.flush();const entries=b.entries.filter(e=>e.name==='click'&&e.startTime>=b.calibrationStart);document.querySelector('#event-timing-calibration').remove();return entries;});
    return {label,delivered:result.length>0,entries:result};
  }
  const calibrationBefore=await calibrate('Calibrate before workload');
  await phaseCapture?.startWorkload();
  const cpuInstrumented=process.env.BIOLENS_CPU_PROFILE==='1';
  const timelineInstrumented=process.env.BIOLENS_TIMELINE_TRACE==='1';
  const commitInstrumented=process.env.BIOLENS_COMMIT_TRACE==='1';
  let timeline=null,timelineMetadata=null;
  let profiler=null,profileStarted=false,clockAnchor=null;
  async function cpuClockMarker(phase){
    return page.evaluate(phase=>{
      function holdMarker(){const until=performance.now()+20;while(performance.now()<until){} }
      function biolensCpuClockBeforeWorkload(){holdMarker();}
      function biolensCpuClockAfterWorkload(){holdMarker();}
      const functionName=phase==='before'?'biolensCpuClockBeforeWorkload':'biolensCpuClockAfterWorkload';
      const browserBeforeMs=performance.now();
      if(phase==='before')biolensCpuClockBeforeWorkload();else biolensCpuClockAfterWorkload();
      const browserAfterMs=performance.now();
      return {phase,functionName,browserBeforeMs,browserAfterMs};
    },phase);
  }
  if(cpuInstrumented){
    profiler=await page.context().newCDPSession(page);await profiler.send('Profiler.enable');await profiler.send('Profiler.setSamplingInterval',{interval:1000});
    clockAnchor={browserBeforeStartMs:await page.evaluate(()=>performance.now())};
    await profiler.send('Profiler.start');profileStarted=true;
    clockAnchor.browserAfterStartMs=await page.evaluate(()=>performance.now());
    clockAnchor.markers=[await cpuClockMarker('before')];
  }
  try {
  if(timelineInstrumented){timeline=await startTimelineCapture(page,testInfo);await page.evaluate(()=>{window.eventTimingBench.traceEnabled=true;performance.mark('biolens-workload:begin',{detail:{now:performance.now(),timeOrigin:performance.timeOrigin}});});}
  if(commitInstrumented)await page.evaluate(()=>{window.__BIOLENS_COMMIT_DIAGNOSTIC__={enabled:true,records:[],count:0,dropped:0,operationId:null};});
  async function begin(op){await page.evaluate(op=>{const b=window.eventTimingBench;b.active={...op,events:[],began:performance.now(),visibleVerified:false};b.operations.push(b.active);if(window.__BIOLENS_COMMIT_DIAGNOSTIC__?.enabled)window.__BIOLENS_COMMIT_DIAGNOSTIC__.operationId=op.id;if(window.__BIOLENS_PHASE_DIAGNOSTIC__?.enabled)window.__BIOLENS_PHASE_DIAGNOSTIC__.operationId=op.id;if(b.traceEnabled)performance.mark(`biolens-operation:${op.id}:begin`,{detail:{now:b.active.began}});},op);}
  async function end(){await page.evaluate(()=>{const b=window.eventTimingBench;b.active.visibleVerified=true;b.active.verifiedAt=performance.now();if(b.traceEnabled)performance.mark(`biolens-operation:${b.active.id}:visible-verified`,{detail:{now:b.active.verifiedAt}});b.active=null;if(window.__BIOLENS_COMMIT_DIAGNOSTIC__)window.__BIOLENS_COMMIT_DIAGNOSTIC__.operationId=null;if(window.__BIOLENS_PHASE_DIAGNOSTIC__)window.__BIOLENS_PHASE_DIAGNOSTIC__.operationId=null;});await page.waitForTimeout(120);}
  for(const layout of ['Studio','Immersive']){
    await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();
    const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
    if(!await editor.isVisible())await page.getByRole('button',{name:'Toggle sequence dock'}).click();
    for(let i=0;i<10;i++){
      // Selection setup is outside measurement; the actual replacement is a
      // Playwright keyboard event with native trusted input/default action.
      await editor.focus();await editor.evaluate(el=>el.setSelectionRange(0,1));
      const display=await editor.evaluate(node=>{const heading=node.closest('.inline-sequence-editor').querySelector('.inline-editor-heading');return {bounds:heading.querySelector('small').textContent,label:heading.querySelector('label').textContent,value:node.value,selectionStart:node.selectionStart,selectionEnd:node.selectionEnd};});
      const target=benchmarkEditorReplacement(work.state,display),old=display.value,base=target.displayReplacement,revision=work.revision,beforeEdits=work.events.filter(event=>event.type==='edit').length;
      expect(target.strand).toBe(orientation.strand);
      const {expectedSequence,...editTarget}=target;
      await begin({id:`${layout}-key-${i}`,layout,kind:'keyboard-substitution',eventName:'keydown',selector:'[aria-label="Edit DNA bases directly"]',expected:base,editTarget});
      await page.keyboard.press(base);
      await expect(editor).toHaveValue(base+old.slice(1));
      await expect.poll(()=>work.revision).toBeGreaterThan(revision);
      await end();
      expect(work.state.sequence).toBe(expectedSequence);
      const edits=work.events.filter(event=>event.type==='edit');expect(edits).toHaveLength(beforeEdits+1);
      expect(edits.at(-1).payload).toMatchObject({start:target.start,end:target.end,sequence:target.sequence,strand:target.strand});
      await expect(panel.locator('[role=status]').first()).toContainText('ready');
    }
    for(let i=0;i<10;i++){
      const visible=await editor.isVisible();
      // Set a stable selector on the existing control, not a replacement UI.
      const toggle=page.getByRole('button',{name:'Toggle sequence dock'});
      await toggle.evaluate(el=>el.dataset.eventTimingControl='dock');
      await begin({id:`${layout}-click-${i}`,layout,kind:'dock-toggle',eventName:'click',selector:'[data-event-timing-control="dock"]',expectedVisible:!visible});
      await toggle.click();
      if(visible)await expect(editor).not.toBeVisible();else await expect(editor).toBeVisible();
      await end();
    }
  }
  if(timeline){await page.evaluate(()=>{performance.mark('biolens-workload:end',{detail:{now:performance.now()}});window.eventTimingBench.traceEnabled=false;});timelineMetadata=await timeline.stop();}
  if(profileStarted)clockAnchor.markers.push(await cpuClockMarker('after'));
  const calibrationAfter=await calibrate('Calibrate after workload');
  if(profileStarted){
    clockAnchor.browserBeforeStopMs=await page.evaluate(()=>performance.now());
    const {profile}=await profiler.send('Profiler.stop');profileStarted=false;
    clockAnchor.browserAfterStopMs=await page.evaluate(()=>performance.now());
    clockAnchor.profileStartUs=profile.startTime;clockAnchor.profileEndUs=profile.endTime;
    await testInfo.attach('main-thread-cpu-profile',{body:Buffer.from(JSON.stringify(profile)),contentType:'application/json'});
  }
  const data=await page.evaluate(()=>{const b=window.eventTimingBench;b.flush();const gl=document.createElement('canvas').getContext('webgl'),ext=gl?.getExtension('WEBGL_debug_renderer_info');return {supported:b.supported,observerError:b.observerError,entries:b.entries,operations:b.operations,device:{userAgent:navigator.userAgent,cores:navigator.hardwareConcurrency,memoryGB:navigator.deviceMemory??null,dpr:devicePixelRatio,viewport:[innerWidth,innerHeight],gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null},assets:performance.getEntriesByType('resource').map(e=>e.name).filter(name=>/\/assets\/.*\.js/.test(name))};});
  const calibrated=calibrationBefore.delivered&&calibrationAfter.delivered;
  const operations=data.operations.map(op=>{
    const event=op.events.length===1?op.events[0]:null;
    const entries=event?data.entries.filter(e=>e.name===event.name&&Math.abs(e.startTime-event.startTime)<1):[];
    const status=!data.supported||data.observerError?'unsupported':!event?.trusted||!op.visibleVerified?'missing':entries.length===1?'observed':entries.length===0&&calibrated?'censored-candidate':'missing';
    const duration=entries.length===1?entries[0].duration:null;
    return {...op,status,entries,duration,boundsMs:duration===null?null:[Math.max(0,duration-4),duration+4]};
  });
  const reports=['Studio','Immersive'].flatMap(layout=>['keyboard-substitution','dock-toggle'].map(kind=>{
    const samples=operations.filter(o=>o.layout===layout&&o.kind===kind),observed=samples.filter(o=>o.status==='observed'),values=observed.map(o=>o.duration).sort((a,b)=>a-b),p95=values[Math.ceil(values.length*.95)-1]??null;
    return {layout,kind,expected:10,completed:samples.filter(o=>o.visibleVerified).length,observed:observed.length,censoredCandidates:samples.filter(o=>o.status==='censored-candidate').length,missing:samples.filter(o=>o.status==='missing').length,unsupported:samples.filter(o=>o.status==='unsupported').length,observedOnlyP95Ms:p95,thresholdMs:50,verdict:observed.length!==10?'inconclusive':p95+4<50?'met':p95-4>=50?'missed':'quantization-overlaps-target'};
  }));
  const report={browser:browser.version(),fixtureIdentity,device:data.device,assets:data.assets,calibrationBefore,calibrationAfter,reports,operations,scientific,unexpected,errors,scope:{bases:100000,genes:400,signals:2000,profiles:5,cache:'warm default five JASPAR profiles',acknowledgments:'mocked workspace API',localScience:'real worker',externalScientificSubmissions:0,minimumDeviceCertification:false},limitations:'Event Timing rendering-update estimate, not GPU presentation or asynchronous local-result completion. 8ms quantization; threshold16ms. Unreported events are candidates for censoring, never counted as fast. Continuous wheel/pointermove excluded. Calibration busy-wait excluded from workload.'};
  if(cpuInstrumented)report.cpuInstrumentation={enabled:true,samplingIntervalUs:1000,clockAnchor,targetCertification:false,warning:'Profiling and two 20ms named clock markers change timing; diagnostic only. Markers occur outside measured operations. CDP brackets remain the fallback if named stack samples are absent or inconsistent; no exact shared-clock timestamp is claimed.'};
  if(timelineInstrumented)report.timelineInstrumentation=timelineMetadata;
  if(phaseCapture){report.phaseInstrumentation=await phaseCapture.stop();report.instrumented=true;if(report.phaseInstrumentation.combinedTimelineDiagnostic)report.diagnosticCombination={mode:'phase-and-timeline',targetCertification:false,purpose:'Correlate same-capture component bodies and commit markers with trace tasks; not exclusive reconciler CPU or performance acceptance.'};}
  report.orientation=orientation;
  report.acknowledgmentProtocol=acknowledgments.snapshot();report.scope.acknowledgments=`${acknowledgmentMode}; route-mocked, not real-server persistence/latency`;report.protocolFailures=benchmarkProtocolFailures(report);
  if(commitInstrumented){const commits=await page.evaluate(()=>{const collector=window.__BIOLENS_COMMIT_DIAGNOSTIC__;collector.enabled=false;return {records:collector.records,count:collector.count,dropped:collector.dropped,triggers:collector.triggers||[],triggerCount:collector.triggerCount||0,triggersDropped:collector.triggersDropped||0};});report.commitInstrumentation={enabled:true,targetCertification:false,...commits,limitations:'Top-level useLayoutEffect commits, not render-attempt counts or component CPU durations. Fixed-label trigger markers identify setter/queue entry, not proof of exclusive causation. Operation association is the active benchmark window; later asynchronous commits are outside. Includes normal child-before-parent ordering and development StrictMode behavior if enabled.'};await testInfo.attach('component-commit-observations',{body:Buffer.from(JSON.stringify(report.commitInstrumentation)),contentType:'application/json'});}
  await testInfo.attach('event-timing-observations',{body:Buffer.from(JSON.stringify(report)),contentType:'application/json'});
  console.log('AUT42_EVENT_TIMING '+JSON.stringify(report));
  expect(report.protocolFailures).toEqual([]);expect(operations).toHaveLength(40);expect(operations.every(op=>op.visibleVerified&&op.events.length===1&&op.events[0].trusted)).toBe(true);
  expect(work.events.filter(e=>e.type==='edit')).toHaveLength(20);expect(work.state.sequence.length).toBe(100000);
  expect(scientific).toBe(0);expect(unexpected).toEqual([]);expect(errors).toEqual([]);
  } finally {
    if(commitInstrumented)await page.evaluate(()=>{if(window.__BIOLENS_COMMIT_DIAGNOSTIC__)window.__BIOLENS_COMMIT_DIAGNOSTIC__.enabled=false;}).catch(()=>{});
    if(timeline)await timeline.stop(true);
    if(profiler){if(profileStarted){try{const {profile}=await profiler.send('Profiler.stop');await testInfo.attach('main-thread-cpu-profile-incomplete',{body:Buffer.from(JSON.stringify(profile)),contentType:'application/json'});}catch(error){await testInfo.attach('cpu-profile-capture-error',{body:Buffer.from(String(error)),contentType:'text/plain'});}}await profiler.detach();}
  }
  } finally {await phaseCapture?.stop(true);}
});
