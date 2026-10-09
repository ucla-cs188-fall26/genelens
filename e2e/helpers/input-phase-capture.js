export function assertIsolatedPhaseCapture(environment){
 const combined=environment.BIOLENS_PHASE_TIMELINE==='1';
 if(combined){
  if(environment.BIOLENS_PHASE_TRACE!=='1'||environment.BIOLENS_TIMELINE_TRACE!=='1')throw Error('BIOLENS_PHASE_TIMELINE requires both PHASE_TRACE=1 and TIMELINE_TRACE=1');
  const forbidden=['BIOLENS_CPU_PROFILE','BIOLENS_COMMIT_TRACE','BIOLENS_LONG_FRAME_TRACE','BIOLENS_COMPOSITOR_TRACE'].filter(key=>environment[key]==='1');
  if(forbidden.length)throw Error(`Combined phase/timeline diagnostic cannot include ${forbidden.join(', ')}`);
  return;
 }
 if(environment.BIOLENS_PHASE_TRACE!=='1')return;
 const conflicts=['BIOLENS_CPU_PROFILE','BIOLENS_TIMELINE_TRACE','BIOLENS_COMMIT_TRACE','BIOLENS_LONG_FRAME_TRACE'].filter(key=>environment[key]==='1');
 if(conflicts.length)throw Error(`BIOLENS_PHASE_TRACE must run separately from ${conflicts.join(', ')}`);
}
/** Self-contained test listener installation; intentionally records no key/data/DNA. */
export function installInputPhaseCapture(){
 const host=globalThis,limit=1000,types=['keydown','beforeinput','input','keyup'];
 const runtime=host.__BIOLENS_PHASE_DIAGNOSTIC__={enabled:true,operationId:null,records:[],counts:{},dropped:{},errors:[]};
 const data={enabled:true,startedAt:performance.now(),timeOrigin:performance.timeOrigin,endedAt:null,incomplete:false,limitPerType:limit,events:Object.fromEntries(types.map(type=>[type,[]])),dropped:Object.fromEntries(types.map(type=>[type,0])),errors:[],droppedErrors:0,listenerTimeMs:0,listenersCalled:0,limitations:'Pair capture/bubble only by identical event id. Missing bubble can mean stopped propagation, installation failure or capped records, never zero duration. Document listener span is not exact handler CPU time; default action/subsequent input and React work may occur outside it. Runtime render attempts may abort; nested spans cannot be summed. Worker clock is separate. Instrumented diagnostic, not acceptance or presentation evidence.'};
 const listeners=[];let stopped=false,workloadStarted=false;const identities=new WeakMap();let eventId=0;
 const failure=error=>{if(data.errors.length<16)data.errors.push(String(error).slice(0,1024));else data.droppedErrors++;};
 for(const type of types)for(const capture of [true,false]){
  const listener=event=>{if(stopped)return;const began=performance.now();data.listenersCalled++;try{
   if(data.events[type].length>=limit){data.dropped[type]++;return;}
   if(!identities.has(event))identities.set(event,++eventId);
   const id=runtime.operationId,operationId=typeof id==='string'&&/^(?:(?:Studio|Immersive)-(?:key|click)-\d{1,3}|operation-\d{1,3})$/.test(id)?id:null;
   data.events[type].push({id:identities.get(event),type,phase:capture?'capture':'bubble',eventPhase:event.eventPhase,at:began,eventTime:Number.isFinite(event.timeStamp)?event.timeStamp:null,trusted:event.isTrusted===true,operationId,editorTarget:event.target?.getAttribute?.('aria-label')==='Edit DNA bases directly',defaultPrevented:event.defaultPrevented===true});
  }catch(error){failure(error);}finally{data.listenerTimeMs+=performance.now()-began;}};
  try{document.addEventListener(type,listener,capture);listeners.push({type,listener,capture});}catch(error){failure(error);}
 }
 data.installedListeners=listeners.length;
 host.__BIOLENS_INPUT_PHASE_CAPTURE__={startWorkload(){if(stopped||workloadStarted)return;workloadStarted=true;data.workloadStartedAt=performance.now();data.setupSummary={startedAt:data.startedAt,endedAt:data.workloadStartedAt,eventCounts:Object.fromEntries(types.map(type=>[type,data.events[type].length])),dropped:{...data.dropped},errors:[...data.errors],runtimeCounts:{...runtime.counts},runtimeDropped:{...runtime.dropped},runtimeErrors:[...runtime.errors],scope:'Pre-workload startup/warmup/calibration records intentionally summarized, not measured operations'};for(const type of types){data.events[type]=[];data.dropped[type]=0;}data.errors=[];data.droppedErrors=0;data.listenerTimeMs=0;data.listenersCalled=0;runtime.records=[];runtime.counts={};runtime.dropped={};runtime.errors=[];runtime.operationId=null;},stop(incomplete=false){if(stopped)return data;stopped=true;runtime.enabled=false;data.incomplete=incomplete;for(const {type,listener,capture} of listeners)try{document.removeEventListener(type,listener,capture);}catch(error){failure(error);data.incomplete=true;}data.endedAt=performance.now();data.runtime=runtime;data.attributionComplete=workloadStarted&&listeners.length===8&&!data.incomplete&&!data.errors.length&&!data.droppedErrors&&!Object.values(data.dropped).some(Boolean)&&!runtime.errors.length&&!Object.values(runtime.dropped).some(Boolean);return data;}};
}

export async function prepareInputPhaseCapture(page,testInfo,{enabled=false,environment=process.env}={}){
 assertIsolatedPhaseCapture(environment);
 if(!enabled)return null;
 await page.addInitScript(installInputPhaseCapture);let result=null;
 return {async startWorkload(){await page.evaluate(()=>globalThis.__BIOLENS_INPUT_PHASE_CAPTURE__?.startWorkload());},async stop(incomplete=false){if(result)return result;try{result=await page.evaluate(incomplete=>globalThis.__BIOLENS_INPUT_PHASE_CAPTURE__?.stop(incomplete)??{enabled:true,incomplete:true,errors:['Diagnostic document installation unavailable']},incomplete);}catch(error){result={enabled:true,incomplete:true,errors:[String(error)]};}result.combinedTimelineDiagnostic=environment.BIOLENS_PHASE_TIMELINE==='1';result.targetCertification=false;try{await testInfo.attach('input-phase-observations',{body:Buffer.from(JSON.stringify(result)),contentType:'application/json'});}catch(error){(result.errors??=[]).push(String(error));result.incomplete=true;}return result;}};
}
