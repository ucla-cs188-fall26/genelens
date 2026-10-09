/** Diagnostic-only CDP capture. Markers bracket, never enter measured operations.
 * The clock brackets are uncertainty bounds, not a fabricated shared timestamp. */
export async function startCpuCapture(page,testInfo,{enabled=false}={}){
 if(!enabled)return null;
 const metadata={enabled:true,samplingIntervalUs:1000,clockAnchor:{markers:[]},targetCertification:false,warning:'Main-thread sampling and two20ms named clock markers alter timing. Markers are outside operations; missing/inconsistent named samples fall back to CDP clock brackets. Workers/GPU excluded.'};
 let session=null,started=false,closed=false;
 const error=async value=>{(metadata.errors??=[]).push(String(value));try{await testInfo.attach('cpu-profile-capture-error',{body:Buffer.from(String(value)),contentType:'text/plain'});}catch{}};
 async function marker(phase){return page.evaluate(phase=>{
  if(window.localFeedbackBench?.active)throw Error('CPU clock marker cannot run inside a measured operation');
  function holdMarker(){const end=performance.now()+20;while(performance.now()<end){}}
  function biolensCpuClockBeforeWorkload(){holdMarker();}
  function biolensCpuClockAfterWorkload(){holdMarker();}
  const browserBeforeMs=performance.now();if(phase==='before')biolensCpuClockBeforeWorkload();else biolensCpuClockAfterWorkload();
  return {phase,functionName:phase==='before'?'biolensCpuClockBeforeWorkload':'biolensCpuClockAfterWorkload',browserBeforeMs,browserAfterMs:performance.now()};
 },phase);}
 async function stop(incomplete=false){
  if(closed)return metadata;closed=true;metadata.incomplete=incomplete;
  try{
   if(started){
    if(!incomplete)try{metadata.clockAnchor.markers.push(await marker('after'));}catch(problem){metadata.incomplete=true;await error(problem);}
    try{metadata.clockAnchor.browserBeforeStopMs=await page.evaluate(()=>performance.now());}catch(problem){await error(problem);}
    const {profile}=await session.send('Profiler.stop');started=false;
    try{metadata.clockAnchor.browserAfterStopMs=await page.evaluate(()=>performance.now());}catch(problem){await error(problem);}
    metadata.clockAnchor.profileStartUs=profile.startTime;metadata.clockAnchor.profileEndUs=profile.endTime;
    await testInfo.attach(metadata.incomplete?'main-thread-cpu-profile-incomplete':'main-thread-cpu-profile',{body:Buffer.from(JSON.stringify(profile)),contentType:'application/json'});
   }
  }catch(problem){metadata.incomplete=true;await error(problem);}
  finally{if(session)try{await session.detach();}catch(problem){await error(problem);}try{await testInfo.attach('cpu-clock-anchors',{body:Buffer.from(JSON.stringify(metadata)),contentType:'application/json'});}catch(problem){await error(problem);}}
  return metadata;
 }
 try{
  session=await page.context().newCDPSession(page);await session.send('Profiler.enable');await session.send('Profiler.setSamplingInterval',{interval:1000});
  metadata.clockAnchor.browserBeforeStartMs=await page.evaluate(()=>performance.now());started=true;await session.send('Profiler.start');metadata.clockAnchor.browserAfterStartMs=await page.evaluate(()=>performance.now());metadata.clockAnchor.markers.push(await marker('before'));
 }catch(problem){await error(problem);await stop(true);throw problem;}
 return {stop,metadata};
}
