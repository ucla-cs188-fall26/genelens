import {parsePresentationTrace} from './input-presentation-trace.js';
// Diagnostic only. CDP stream limits are distinct from browser trace-buffer
// capacity; partial streams are attached as bytes, never advertised as JSON.
import {assertIsolatedPhaseCapture} from './input-phase-capture.js';
export function categoryDiscoveryEvidence(categories,{maxBytes=65536,maxEntries=4096}={}){
  if(!Array.isArray(categories)||categories.some(value=>typeof value!=='string'))throw new Error('Invalid category discovery response');
  if(!Number.isSafeInteger(maxBytes)||maxBytes<2||!Number.isSafeInteger(maxEntries)||maxEntries<0)throw new Error('Invalid category evidence limits');
  const entries=[];let jsonBytes=2;
  for(const value of categories){
    if(entries.length===maxEntries||value.length>maxBytes)break;
    const size=Buffer.byteLength(JSON.stringify(value),'utf8')+(entries.length?1:0);
    if(jsonBytes+size>maxBytes)break;
    entries.push(value);jsonBytes+=size;
  }
  return {entries,totalCount:categories.length,retainedCount:entries.length,truncated:entries.length!==categories.length,jsonBytes,maxBytes,maxEntries,retention:'Exact response strings in original order; bounded prefix, never partial strings.'};
}
export function validateCompositorCapture(environment,enabled=environment.BIOLENS_COMPOSITOR_TRACE==='1'){
  if(environment.BIOLENS_COMPOSITOR_EXPLICIT==='1'&&(!enabled||environment.BIOLENS_COMMIT_TRACE==='1'||environment.BIOLENS_LONG_FRAME_TRACE==='1'))throw new Error('Explicit compositor categories require isolated COMPOSITOR_TRACE and TIMELINE_TRACE.');
  if(enabled&&(environment.BIOLENS_TIMELINE_TRACE!=='1'||environment.BIOLENS_CPU_PROFILE==='1'||environment.BIOLENS_PHASE_TRACE==='1'))throw new Error('Compositor diagnostic requires TIMELINE_TRACE=1 separately from CPU_PROFILE and PHASE_TRACE.');
}
export async function startTimelineCapture(page,testInfo,{maxBytes=20*1024*1024,compositor=process.env.BIOLENS_COMPOSITOR_TRACE==='1',environment=process.env,inputPresentation=false,framePipeline=false}={}){
  if(framePipeline&&!inputPresentation)throw Error('Frame pipeline requires supplemental input presentation capture.');
  if(inputPresentation&&(compositor||['BIOLENS_TIMELINE_TRACE','BIOLENS_CPU_PROFILE','BIOLENS_PHASE_TRACE','BIOLENS_NAVIGATION_CPU_DIAGNOSTIC','BIOLENS_NAVIGATION_COLD_CPU_DIAGNOSTIC'].some(key=>environment[key]==='1')))throw Error('Input presentation capture requires an isolated diagnostic.');
  assertIsolatedPhaseCapture(environment);
  validateCompositorCapture(environment,compositor);
  const client=await page.context().newCDPSession(page);
  const categories=inputPresentation?['input','latencyInfo','blink.user_timing']:['devtools.timeline','blink.user_timing','input','latencyInfo',
    'disabled-by-default-devtools.timeline','disabled-by-default-devtools.timeline.frame'];
  if(framePipeline)categories.push('benchmark','graphics.pipeline');
  const metadata={framePipelineDiagnostic:framePipeline,enabled:true,targetCertification:false,combinedPhaseDiagnostic:environment.BIOLENS_PHASE_TIMELINE==='1',categories,maxBytes,
    inputPresentationDiagnostic:inputPresentation,
    clockDomains:'Trace timestamps are Chromium monotonic microseconds; browser operation fields are performance.now milliseconds. Correlate named User Timing marks; do not assume identical origins.',
    limitations:'Instrumentation changes timing. Begin/verified markers bracket automation checks, not photon presentation. Trace rendering/compositor events describe browser work, not measured screen photons.'};
  let finishPromise;
  if(compositor){
    metadata.compositor={requested:['cc','viz','gpu'],enabled:[],absent:[],discoveryError:null,discoveryEvidence:null};
    try{
      const response=await client.send('Tracing.getCategories');
      metadata.compositor.discoveryEvidence=categoryDiscoveryEvidence(response.categories);
      metadata.compositor.enabled=metadata.compositor.requested.filter(value=>response.categories.includes(value));
      metadata.compositor.absent=metadata.compositor.requested.filter(value=>!response.categories.includes(value));
    }catch(error){metadata.compositor.discoveryError=String(error);}
    metadata.compositor.interpretation='Enabled/absent record exact response-string matches only, not presence or absence of constituent category tags or captured compositor events. Discovery evidence retains a bounded raw prefix. Discovery failure leaves availability unknown. Category names do not prove hardware execution or screen presentation. Partial traces cannot establish missing work as zero.';
    // Opt-in diagnostic probe: empty discovery has already coexisted with
    // captured cc/GPUTask events. Request only the three named category filters,
    // preserving discovery verbatim rather than inventing support confirmation.
    const explicit=environment.BIOLENS_COMPOSITOR_EXPLICIT==='1';
    metadata.compositor.selectionPolicy=explicit?'explicit-known-tags':'discovered-exact-names';
    metadata.compositor.explicitCategories=explicit?[...metadata.compositor.requested]:[];
    metadata.compositor.includedCategories=[...new Set([...metadata.compositor.enabled,...metadata.compositor.explicitCategories])];
    categories.push(...metadata.compositor.includedCategories);
    if(explicit)metadata.compositor.interpretation+=' Explicit categories are attempted filters, not discovered or confirmed support; inspect actual captured events. No wildcard or disabled-by-default category expansion is requested.';
  }
  try{
    await client.send('Tracing.start',{transferMode:'ReturnAsStream',streamFormat:'json',streamCompression:'none',
      traceConfig:{recordMode:'recordContinuously',traceBufferSizeInKb:20480,includedCategories:categories}});
  }catch(error){await client.detach();throw error;}
  return {metadata,stop(incomplete=false){
    if(finishPromise)return finishPromise;
    finishPromise=(async()=>{
      let stream=null,timer=null,expired=false,completeHandler=null;
      const chunks=[];let bytes=0,truncated=false,eof=false,captureError=null;
      try{
        const completed=new Promise((resolve,reject)=>{
          completeHandler=event=>{if(expired){if(event.stream)client.send('IO.close',{handle:event.stream}).catch(()=>{});return;}resolve(event);};
          client.on('Tracing.tracingComplete',completeHandler);
          timer=setTimeout(()=>{expired=true;reject(new Error('Trace completion timed out after 30 seconds'));},30000);
        });
        await client.send('Tracing.end');
        const event=await completed;clearTimeout(timer);timer=null;
        metadata.dataLossOccurred=!!event.dataLossOccurred;stream=event.stream;
        if(!stream)throw new Error('Tracing completed without a stream');
        while(!eof){
          const part=await client.send('IO.read',{handle:stream,size:65536});
          const data=Buffer.from(part.data,part.base64Encoded?'base64':'utf8');
          const remaining=maxBytes-bytes;
          if(data.length>remaining){if(remaining>0)chunks.push(data.subarray(0,remaining));bytes+=Math.max(0,remaining);truncated=true;break;}
          chunks.push(data);bytes+=data.length;eof=!!part.eof;
          if(bytes===maxBytes&&!eof){truncated=true;break;}
        }
      }catch(error){captureError=String(error);}
      finally{
        if(timer)clearTimeout(timer);
        if(stream)try{await client.send('IO.close',{handle:stream});}catch(error){captureError??=String(error);}
        if(completeHandler)client.off('Tracing.tracingComplete',completeHandler);
        await client.detach().catch(()=>{});
      }
      Object.assign(metadata,{bytes,truncated,eof,incompleteWorkload:incomplete,captureError,
        complete:eof&&!truncated&&!captureError&&!metadata.dataLossOccurred&&!incomplete});
      if(bytes)await testInfo.attach(metadata.complete?'browser-timeline-trace':'browser-timeline-trace-partial',
        {body:Buffer.concat(chunks),contentType:eof&&!truncated?'application/json':'application/octet-stream'});
      await testInfo.attach('browser-timeline-capture-metadata',{body:Buffer.from(JSON.stringify(metadata)),contentType:'application/json'});
      return inputPresentation?{metadata,trace:metadata.complete?parsePresentationTrace(Buffer.concat(chunks).toString('utf8')):null}:metadata;
    })();
    return finishPromise;
  }};
}
