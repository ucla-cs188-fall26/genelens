import {test,expect} from '@playwright/test';
import {createHash} from 'node:crypto';
import {initialState,applyAction} from '../shared/model.js';
test('AUT42 synthetic dense 100kb browser observations',async({page,browser},testInfo)=>{
  test.setTimeout(240000);
  const user={id:'perf',name:'Synthetic benchmark',color:'#66dfb1'};
  const tracks=[{id:'synthetic-genes',kind:'genes',label:'Synthetic genes',features:Array.from({length:400},(_,i)=>({start:i*240,end:i*240+200,name:'synthetic-gene-'+i,strand:i%2?'+':'-'}))},{id:'synthetic-signal',kind:'acetylation',type:'wig',label:'Synthetic signal',features:Array.from({length:2000},(_,i)=>({start:i*50,end:i*50+40,value:i%19,name:'synthetic-signal-'+i}))}];
  const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'synthetic-benchmark',start:0,sequence:'ACGT'.repeat(25000),source:'SIMULATED',tracks}});state.view={...state.view,span:200,center:100,sceneLevel:'sequence',dockOpen:true};
  const work={id:'perf-work',owner:user.id,name:'Synthetic 100kb dense benchmark',state,initial:structuredClone(state),events:[],revision:0,members:[user]};let requests=0,scientific=0;const errors=[];
  // Hash the immutable input before edits, outside the timed browser workload.
  const sha256=value=>createHash('sha256').update(value).digest('hex');
  const fixtureIdentity={algorithm:'SHA-256',sequence:sha256(state.sequence),tracks:sha256(JSON.stringify(tracks)),initialState:sha256(JSON.stringify(state)),serialization:'UTF-8 sequence and JSON.stringify objects in declared fixture order'};
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:true,collection:'jaspar-core-vertebrates-2026',orfs:false,guides:false,primers:false}));
    window.bench={workers:[],acks:[],frames:[],changes:[]};const Original=window.Worker;
    window.Worker=class extends Original{constructor(...args){super(...args);const sent=new Map();const post=this.postMessage.bind(this);this.postMessage=(data,...rest)=>{sent.set(data.id,performance.now());window.bench.workers.push({event:'send',id:data.id,time:performance.now(),bases:data.input?.state.sequence.length});return post(data,...rest);};this.addEventListener('message',({data})=>window.bench.workers.push({event:'done',id:data.id,time:performance.now(),duration:performance.now()-sent.get(data.id),mode:data.result?.motifs?.incremental}));}};
    const fetchOriginal=window.fetch;window.fetch=async(...args)=>{const start=performance.now(),response=await fetchOriginal(...args);if(String(args[0]).endsWith('/events'))window.bench.acks.push({start,end:performance.now(),duration:performance.now()-start});return response;};
    let previous=performance.now();function frame(now){window.bench.frames.push(now-previous);previous=now;requestAnimationFrame(frame);}requestAnimationFrame(frame);
  });
  await page.route('**/api/**',async route=>{requests++;const path=new URL(route.request().url()).pathname;let data=work;if(route.request().method()==='POST'&&/train|generate|optimiz|research|predict|submit/.test(path))scientific++;
    if(path==='/api/auth/me')data={user};else if(path==='/api/organisms')data=[];else if(path==='/api/workspaces')data=[work];else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};else if(path.endsWith('/events')){const event={...route.request().postDataJSON(),revision:++work.revision,userId:user.id,time:Date.now()};work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};}else if(path.endsWith('/models')||path.includes('/alphafold/')||path.includes('/search'))data=[];await route.fulfill({json:data});});
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();await page.getByRole('button',{name:'Automatic local context',exact:true}).click();const panel=page.getByRole('region',{name:'Automatic local analysis'});await expect(panel.locator('[role=status]').first()).toContainText('ready');
  const cpuInstrumentation=process.env.BIOLENS_CPU_PROFILE==='1';let profiler=null,profileStarted=false;
  if(cpuInstrumentation){profiler=await page.context().newCDPSession(page);await profiler.send('Profiler.enable');await profiler.send('Profiler.setSamplingInterval',{interval:1000});await profiler.send('Profiler.start');profileStarted=true;}
  const reports=[];
  try {
  for(const layout of ['Studio','Immersive']){
    await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});if(!await editor.isVisible())await page.getByRole('button',{name:'Toggle sequence dock'}).click();
    const measurements=await page.evaluate(async()=>{
      const results=[],panel=document.querySelector('[aria-label="Automatic local analysis"]'),editor=document.querySelector('[aria-label="Edit DNA bases directly"]');
      for(let i=0;i<20;i++){
        const start=performance.now(),initial=window.bench.workers.length;const value=(editor.value[0]==='A'?'T':'A')+editor.value.slice(1);Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(editor,value);editor.dispatchEvent(new Event('input',{bubbles:true}));
        const visible=performance.now()-start;
        const feedback=await new Promise(resolve=>{let changed=false;const observer=new MutationObserver(()=>{if(window.bench.workers.slice(initial).some(event=>event.event==='done'))changed=true;if(changed&&panel.querySelector('[role=status]')?.textContent.startsWith('ready')){observer.disconnect();clearTimeout(timer);resolve(performance.now()-start);}});observer.observe(panel,{subtree:true,childList:true,characterData:true});const timer=setTimeout(()=>{observer.disconnect();resolve(null);},10000);});
        results.push({visible,feedback,timedOut:feedback===null});await new Promise(resolve=>setTimeout(resolve,100));
      }return results;
    });reports.push({layout,measurements});expect(work.state.sequence.length).toBe(100000);
  }
  const device=await page.evaluate(()=>{const gl=document.createElement('canvas').getContext('webgl'),ext=gl?.getExtension('WEBGL_debug_renderer_info');return {ua:navigator.userAgent,cores:navigator.hardwareConcurrency,memoryGB:navigator.deviceMemory,viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unavailable',heap:performance.memory?{used:performance.memory.usedJSHeapSize,total:performance.memory.totalJSHeapSize}:null,bench:window.bench};});
  const interactions=await page.evaluate(async()=>{
    const samples=[];for(const kind of ['selection','layout'])for(let i=0;i<10;i++){
      const start=performance.now(),count=window.bench.workers.filter(x=>x.event==='send').length;
      if(kind==='selection'){const editor=document.querySelector('[aria-label="Edit DNA bases directly"]');editor.focus();editor.setSelectionRange(i,i+3);editor.dispatchEvent(new Event('select',{bubbles:true}));}
      if(kind==='layout'){const group=document.querySelector('[aria-label="Workspace layout"]');[...group.querySelectorAll('button')].find(button=>button.textContent.trim()===(i%2?'Studio':'Immersive')).click();}
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));samples.push({kind,dispatchToTwoRaf:performance.now()-start,workerSends:window.bench.workers.filter(x=>x.event==='send').length-count});
    }return samples;
  });
  await page.evaluate(()=>{window.bench.pan=[];document.querySelector('.scene canvas').addEventListener('pointermove',event=>{if(event.buttons!==2)return;const start=performance.now(),count=window.bench.workers.filter(x=>x.event==='send').length;requestAnimationFrame(()=>requestAnimationFrame(()=>window.bench.pan.push({duration:performance.now()-start,workerSends:window.bench.workers.filter(x=>x.event==='send').length-count})));});});
  const canvas=await page.locator('.scene canvas').boundingBox();await page.mouse.move(canvas.x+canvas.width/2,canvas.y+canvas.height/2);await page.mouse.down({button:'right'});for(let i=0;i<10;i++){await page.mouse.move(canvas.x+canvas.width/2+i*2,canvas.y+canvas.height/2);await page.waitForTimeout(60);}await page.mouse.up({button:'right'});
  interactions.push(...await page.evaluate(()=>window.bench.pan.map(sample=>({kind:'pan',dispatchToTwoRaf:sample.duration,workerSends:sample.workerSends}))));
  if(profiler&&profileStarted){const {profile}=await profiler.send('Profiler.stop');profileStarted=false;await testInfo.attach('main-thread-cpu-profile',{body:Buffer.from(JSON.stringify(profile)),contentType:'application/json'});}
  function summary(values){const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b);return {requested:values.length,n:sorted.length,missing:values.length-sorted.length,complete:sorted.length===values.length&&values.length>0,p50:sorted[Math.ceil(sorted.length*.5)-1]??null,p95:sorted[Math.ceil(sorted.length*.95)-1]??null,max:sorted.at(-1)??null};}
  const metrics={browser:browser.version(),reports:reports.map(report=>({layout:report.layout,expectedEdits:20,timeouts:report.measurements.filter(sample=>sample.timedOut).length,inputDispatch:summary(report.measurements.map(x=>x.visible)),editToReady:summary(report.measurements.map(x=>x.feedback))})),device:{...device,bench:undefined},worker:{sends:device.bench.workers.filter(x=>x.event==='send').length,done:device.bench.workers.filter(x=>x.event==='done').length,duration:summary(device.bench.workers.filter(x=>x.event==='done').map(x=>x.duration)),first:device.bench.workers.find(x=>x.event==='done')},ack:summary(device.bench.acks.map(x=>x.duration)),raf:summary(device.bench.frames),interactions:['selection','layout','pan'].map(kind=>({kind,twoRaf:summary(interactions.filter(x=>x.kind===kind).map(x=>x.dispatchToTwoRaf)),workerSends:interactions.filter(x=>x.kind===kind).reduce((sum,x)=>sum+x.workerSends,0)})),requests,scientific,errors,editEvents:work.events.filter(e=>e.type==='edit').length};
  metrics.scope={editedBasesPerOperation:1,loadedAnalysisBases:100000,visibleEditorBases:200,profiles:5,editsPerLayout:20,totalExpectedEdits:40,cache:'Warm five-profile cache; alternating substitution/restoration after initial full scan',network:'Mocked workspace acknowledgment; no scientific submissions',fixture:'Synthetic 400 interval features and 2,000 signal features, not measured biological evidence'};
  metrics.fixtureIdentity=fixtureIdentity;
  const verdict=(measurement,limit)=>!measurement.complete?'incomplete':measurement.p95<limit?'met':'missed';
  metrics.targets={visibleAcknowledgment:{thresholdMs:50,verdict:'not-measured',reason:'Synchronous input dispatch and mocked server acknowledgment are not visible acknowledgment or presented paint.'},shortEditFeedback:metrics.reports.map(report=>({layout:report.layout,thresholdMs:100,verdict:report.editToReady.n!==20?'incomplete':verdict(report.editToReady,100),measurement:'One-base edit to current local-analysis ready DOM status; not compositor presentation.'})),frameIntervals:{thresholdMs:33,verdict:verdict(metrics.raf,33),measurement:'requestAnimationFrame callback intervals, not confirmed compositor-presented frames'},minimumDeviceCertification:false};
  metrics.completeness={expectedEdits:40,recordedEdits:metrics.editEvents,expectedFeedbackSamples:40,validFeedbackSamples:metrics.reports.reduce((n,report)=>n+report.editToReady.n,0),feedbackTimeouts:metrics.reports.reduce((n,report)=>n+report.timeouts,0)};
  if(cpuInstrumentation)metrics.cpuInstrumentation={enabled:true,samplingIntervalUs:1000,scope:'Chromium main-thread samples during 40 edits and interaction cycles; workers/GPU excluded',targetCertification:false,warning:'Profiling overhead changes timing; use this run for diagnosis, not target certification.'};
  console.log('AUT42_RESULT '+JSON.stringify(metrics));expect(errors).toEqual([]);expect(scientific).toBe(0);
  expect(metrics.editEvents,'Every requested substitution must produce one DNA edit').toBe(40);
  for(const report of metrics.reports){expect(report.inputDispatch.requested).toBe(20);expect(report.inputDispatch.n).toBe(20);expect(report.editToReady.requested).toBe(20);expect(report.editToReady.n,'Feedback timeouts must fail sample completeness, not disappear from percentiles').toBe(20);expect(report.timeouts).toBe(0);}
  } finally {
    if(profiler){if(profileStarted){try{const {profile}=await profiler.send('Profiler.stop');await testInfo.attach('main-thread-cpu-profile-incomplete',{body:Buffer.from(JSON.stringify(profile)),contentType:'application/json'});}catch(error){await testInfo.attach('cpu-profile-capture-error',{body:Buffer.from(String(error)),contentType:'text/plain'});}}await profiler.detach();}
  }
});
