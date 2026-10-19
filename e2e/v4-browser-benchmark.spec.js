import {test,expect} from '@playwright/test';
import {createHash} from 'node:crypto';
import {benchmarkOrientation,benchmarkPanDelta} from './helpers/benchmark-orientation.js';
import {initialState,applyAction} from '../shared/model.js';
import {installLocalFeedbackProbe} from './helpers/local-feedback-probe.js';
import {localFeedbackBudgetFailures} from '../problems/v4/check-local-feedback-budget.mjs';
import {JASPAR_PRESET} from '../shared/jaspar-core-preset.js';
import {benchmarkEditorReplacement,benchmarkPreEditIdentity} from './helpers/benchmark-editor-target.js';
import {startCpuCapture} from './helpers/cpu-capture.js';
import {startLongFrameCapture} from './helpers/long-frame-capture.js';
import {prepareInputPhaseCapture,assertIsolatedPhaseCapture} from './helpers/input-phase-capture.js';
import {benchmarkAcknowledgmentMode,createBenchmarkAcknowledgments,benchmarkProtocolFailures} from './helpers/benchmark-acknowledgment.js';

test('AUT42 dense100kb attributed DOM feedback and RAF windows',async({page,browser},testInfo)=>{
 test.setTimeout(540000);
 assertIsolatedPhaseCapture(process.env);
 const acknowledgmentMode=benchmarkAcknowledgmentMode(process.env);
 const orientation=benchmarkOrientation(process.env);
 if(process.env.BIOLENS_LONG_FRAME_TRACE==='1'&&process.env.BIOLENS_CPU_PROFILE==='1')throw Error('Run observer and CPU diagnostics separately');
 const user={guest:false,id:'perf',name:'Synthetic benchmark'},tracks=[{id:'synthetic-genes',kind:'genes',features:Array.from({length:400},(_,i)=>({start:i*240,end:i*240+200,name:'gene-'+i}))},{id:'synthetic-signal',kind:'acetylation',type:'wig',features:Array.from({length:2000},(_,i)=>({start:i*50,end:i*50+40,value:i%19}))}];
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'synthetic-benchmark',start:0,sequence:'ACGT'.repeat(25000),source:'SIMULATED',tracks}});state.view={...state.view,span:200,center:100,sceneLevel:'sequence',dockOpen:true};
 if(orientation.strand==='-')state.view.strand='-';
 const work={id:'perf-work',owner:user.id,name:'Synthetic100kb benchmark',state,initial:structuredClone(state),events:[],revision:0,members:[user]},errors=[],unexpected=[];let scientific=0;
 const acknowledgments=createBenchmarkAcknowledgments(acknowledgmentMode,work,user);
 const sha=value=>createHash('sha256').update(value).digest('hex'),fixtureIdentity={sequence:sha(state.sequence),tracks:sha(JSON.stringify(tracks)),initialState:sha(JSON.stringify(state)),serialization:'UTF-8 sequence / JSON.stringify declared fixture order'};
 const profileIds=JASPAR_PRESET.map(model=>model.id).sort();fixtureIdentity.requestedProfileIds=profileIds;fixtureIdentity.requestedProfileCount=profileIds.length;fixtureIdentity.profileIdsSha256=sha(JSON.stringify(profileIds));fixtureIdentity.expectedModelWindows=JASPAR_PRESET.reduce((sum,model)=>sum+100000-model.width+1,0);
 page.on('pageerror',error=>errors.push(error.message));
 const phaseCapture=await prepareInputPhaseCapture(page,testInfo,{enabled:process.env.BIOLENS_PHASE_TRACE==='1'});
 try {
 await page.addInitScript(profileIds=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:true,collection:'jaspar-core-vertebrates-2026',profileIds,orfs:false,guides:false,primers:false}));},profileIds);await page.addInitScript(installLocalFeedbackProbe);
 await page.route('**/api/**',async route=>{const request=route.request(),path=new URL(request.url()).pathname,method=request.method();let data;
  if(method==='GET'&&path==='/api/auth/me')data={user};else if(method==='GET'&&path==='/api/organisms')data=[];else if(method==='GET'&&path==='/api/workspaces')data=[work];else if(method==='GET'&&path===`/api/workspaces/${work.id}`){acknowledgments.workspaceRead();data=work;}
  else if(method==='GET'&&path.endsWith('/computation-policies'))data={policies:[],runs:[]};else if(method==='GET'&&/\/(models|jobs|similarity|chromosomes)$/.test(path))data=[];
  else if(method==='POST'&&path===`/api/workspaces/${work.id}/events`)return route.fulfill(acknowledgments.respond(request.postDataJSON()));
  else{unexpected.push(`${method} ${path}`);if(method==='POST')scientific++;return route.fulfill({status:400,json:{error:'Unexpected benchmark endpoint'}});}await route.fulfill({json:data});
 });
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();await page.getByRole('button',{name:'Automatic local context',exact:true}).click();await expect(page.locator('.automatic-analysis [role=status]').first()).toContainText('ready');
 const cpuCapture=await startCpuCapture(page,testInfo,{enabled:process.env.BIOLENS_CPU_PROFILE==='1'});
 await phaseCapture?.startWorkload();
 const longFrameCapture=await startLongFrameCapture(page,testInfo,{enabled:process.env.BIOLENS_LONG_FRAME_TRACE==='1'});
 try {
 let serial=0;
 async function measure(layout,kind,eventName,selector,trigger,expectedSequence,editTarget,preEditIdentity){
  await page.evaluate(options=>{window.localFeedbackBench.arm(options);if(window.__BIOLENS_PHASE_DIAGNOSTIC__?.enabled)window.__BIOLENS_PHASE_DIAGNOSTIC__.operationId=options.id;},{id:`operation-${++serial}`,layout,kind,eventName,selector,expectedSequence,editTarget,...preEditIdentity,expectedProfileIds:profileIds,expectedModelWindows:fixtureIdentity.expectedModelWindows});await trigger();
  await page.waitForFunction(()=>{const op=window.localFeedbackBench.active;if(op.start===null)return false;const elapsed=performance.now()-op.start;return elapsed>=10000||elapsed>=250&&(op.kind!=='edit'||op.identityMatched);},null,{timeout:12000}).catch(()=>{});
  return page.evaluate(()=>{const result=window.localFeedbackBench.finish();if(window.__BIOLENS_PHASE_DIAGNOSTIC__)window.__BIOLENS_PHASE_DIAGNOSTIC__.operationId=null;return result;});
 }
 const layouts=page.getByRole('group',{name:'Workspace layout'}),editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
 for(const layout of ['Studio','Immersive']){
  await layouts.getByRole('button',{name:layout,exact:true}).click();if(!await editor.isVisible())await page.getByRole('button',{name:'Toggle sequence dock',exact:true}).click();
  for(let i=0;i<20;i++){
   await editor.focus();await editor.press('Control+Home');await editor.press('Shift+ArrowRight');
   const display=await editor.evaluate(node=>{const heading=node.closest('.inline-sequence-editor').querySelector('.inline-editor-heading');return {bounds:heading.querySelector('small').textContent,label:heading.querySelector('label').textContent,value:node.value,selectionStart:node.selectionStart,selectionEnd:node.selectionEnd};});
   const target=benchmarkEditorReplacement(work.state,display),preEditIdentity=benchmarkPreEditIdentity(work.state),beforeEdits=work.events.filter(event=>event.type==='edit').length,{expectedSequence,...editTarget}=target;
   expect(target.strand).toBe(orientation.strand);
   await measure(layout,'edit','keydown','[aria-label="Edit DNA bases directly"]',()=>editor.press(target.displayReplacement),expectedSequence,editTarget,preEditIdentity);
   await expect.poll(()=>work.state.sequence).toBe(expectedSequence);const edits=work.events.filter(event=>event.type==='edit');expect(edits).toHaveLength(beforeEdits+1);expect(edits.at(-1).payload).toMatchObject({start:target.start,end:target.end,sequence:target.sequence,strand:target.strand});
  }
  for(let i=0;i<10;i++){await editor.focus();await editor.press('Control+Home');for(let n=0;n<i;n++)await editor.press('ArrowRight');await measure(layout,'selection','keydown','[aria-label="Edit DNA bases directly"]',()=>editor.press('Shift+ArrowRight'));await expect.poll(()=>editor.evaluate(node=>node.selectionEnd-node.selectionStart)).toBe(1);}
  for(let i=0;i<10;i++){await layouts.getByRole('button',{name:layout==='Studio'?'Immersive':'Studio',exact:true}).click();await measure(layout,'layout','click','[aria-label="Workspace layout"] button',()=>layouts.getByRole('button',{name:layout,exact:true}).click());await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());}
  await testInfo.attach(`${layout}-before-pan-observations`,{body:JSON.stringify(await page.evaluate(()=>window.localFeedbackBench)),contentType:'application/json'});
  const canvas=page.locator('.scene canvas'),box=await canvas.boundingBox();for(let i=0;i<10;i++){const x=box.x+box.width/2,y=box.y+box.height/2,before=work.state.view.center;expect(await canvas.evaluate((node,p)=>document.elementFromPoint(p.x,p.y)===node,{x,y})).toBe(true);await page.mouse.move(x,y);await page.mouse.down({button:'right'});await measure(layout,'pan','pointermove','.scene canvas',async()=>{await page.mouse.move(x+benchmarkPanDelta(i,orientation),y,{steps:4});await page.mouse.up({button:'right'});});await expect.poll(()=>work.state.view.center).not.toBe(before);}
 }
 const cpuInstrumentation=await cpuCapture?.stop();
 const longFrameInstrumentation=await longFrameCapture?.stop();
 const captured=await page.evaluate(()=>{const b=window.localFeedbackBench,gl=document.createElement('canvas').getContext('webgl'),ext=gl?.getExtension('WEBGL_debug_renderer_info');return {operations:b.operations,requests:b.requests,workers:b.workers,resources:b.resources,probe:{calls:b.probeCalls,timeMs:b.probeMs},device:{ua:navigator.userAgent,cores:navigator.hardwareConcurrency,memoryGB:navigator.deviceMemory??null,viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unavailable'}};});
 const heap=captured.resources.map(row=>row.heap?.used).filter(Number.isFinite);
 const effectiveProfileIds=captured.operations.find(op=>op.identity?.motifs?.profileIds)?.identity.motifs.profileIds||[];
 const report={schema:'biolens-local-feedback-benchmark/2',browser:browser.version(),...captured,fixtureIdentity,instrumented:Boolean(process.env.BIOLENS_CPU_PROFILE==='1'||process.env.BIOLENS_TIMELINE_TRACE==='1'||process.env.BIOLENS_COMMIT_TRACE==='1'),scientific,errors,unexpected,editEvents:work.events.filter(event=>event.type==='edit').length,heapSummary:{availability:heap.length?'sampled':'unavailable',samples:heap.length,first:heap[0]??null,last:heap.at(-1)??null,sampledPeak:heap.length?Math.max(...heap):null},scope:{acknowledgment:'Separate native Event Timing gate; not measured here',feedback:'Trusted keydown to exact identity-matched committed ready DOM result; not compositor presentation',frames:'RAF intervals by operation/layout, at least250ms tail; not presented frames',resources:'Per-operation start/end heap/renderer, sampled not absolute peak',network:'Strict mocked HTTP; no external submissions',cache:'Warm explicit five-profile JASPAR preset (requested IDs/hash/count recorded), alternating substitutions/restorations on100kb',probe:'Demand exact sequence comparison after mutations/RAF; overhead included and reported',minimumDeviceCertification:false}};
 report.summaries=['Studio','Immersive'].flatMap(layout=>['edit','selection','layout','pan'].map(kind=>{const rows=report.operations.filter(op=>op.layout===layout&&op.kind===kind),feedback=rows.map(op=>op.feedbackMs).filter(Number.isFinite).sort((a,b)=>a-b),frames=rows.flatMap(op=>op.frameWindow.intervals);return {layout,kind,expected:kind==='edit'?20:10,observed:rows.length,timeouts:rows.filter(op=>op.status!=='complete').length,feedbackSamples:feedback.length,feedbackP95:feedback[Math.ceil(feedback.length*.95)-1]??null,frameSamples:frames.length,frameWithin33Fraction:frames.length?frames.filter(ms=>ms<=33).length/frames.length:null};}));
 if(cpuInstrumentation)report.cpuInstrumentation=cpuInstrumentation;
 if(longFrameInstrumentation){report.longFrameInstrumentation=longFrameInstrumentation;report.instrumented=true;}
 if(phaseCapture){report.phaseInstrumentation=await phaseCapture.stop();report.instrumented=true;}
 report.effectiveProfiles={ids:effectiveProfileIds,count:effectiveProfileIds.length,sha256:sha(JSON.stringify([...effectiveProfileIds].sort())),scope:'Actual committed motif collection; each sample validates exact requested IDs and model-window coverage'};
 report.orientation=orientation;
 report.scope.panDirection='First pan inward from lower boundary; alternating10px displacements, mirrored for reverse strand, four steps each';
 report.acknowledgmentProtocol=acknowledgments.snapshot();report.scope.network=`Strict mocked HTTP; ${acknowledgmentMode}; no real server persistence/latency measurement`;report.protocolFailures=benchmarkProtocolFailures(report);
 report.budgetFailures=localFeedbackBudgetFailures(report);console.log('AUT42_RESULT '+JSON.stringify(report));await testInfo.attach('local-feedback-observation',{body:JSON.stringify(report),contentType:'application/json'});
 expect(report.protocolFailures).toEqual([]);expect(errors).toEqual([]);expect(unexpected).toEqual([]);expect(scientific).toBe(0);expect(report.editEvents).toBe(40);expect(report.operations.filter(op=>op.status!=='complete')).toEqual([]);
 // Standard run preserves observations; standalone CLI/explicit mode gates targets.
 if(process.env.BIOLENS_ENFORCE_LOCAL_BUDGET==='1')expect(report.budgetFailures).toEqual([]);
 } finally {await longFrameCapture?.stop(true);await cpuCapture?.stop(true);}
 } finally {await phaseCapture?.stop(true);}
});
