// Diagnostic only. CDP stream limits are distinct from browser trace-buffer
// capacity; partial streams are attached as bytes, never advertised as JSON.
export function validateCompositorCapture(environment,enabled=environment.BIOLENS_COMPOSITOR_TRACE==='1'){
  if(enabled&&(environment.BIOLENS_TIMELINE_TRACE!=='1'||environment.BIOLENS_CPU_PROFILE==='1'||environment.BIOLENS_PHASE_TRACE==='1'))throw new Error('Compositor diagnostic requires TIMELINE_TRACE=1 separately from CPU_PROFILE and PHASE_TRACE.');
}
export async function startTimelineCapture(page,testInfo,{maxBytes=20*1024*1024,compositor=process.env.BIOLENS_COMPOSITOR_TRACE==='1',environment=process.env}={}){
  validateCompositorCapture(environment,compositor);
  const client=await page.context().newCDPSession(page);
  const categories=['devtools.timeline','blink.user_timing','input','latencyInfo',
    'disabled-by-default-devtools.timeline','disabled-by-default-devtools.timeline.frame'];
  const metadata={enabled:true,targetCertification:false,categories,maxBytes,
    clockDomains:'Trace timestamps are Chromium monotonic microseconds; browser operation fields are performance.now milliseconds. Correlate named User Timing marks; do not assume identical origins.',
    limitations:'Instrumentation changes timing. Begin/verified markers bracket automation checks, not photon presentation. Trace rendering/compositor events describe browser work, not measured screen photons.'};
  let finishPromise;
  if(compositor){
    metadata.compositor={requested:['cc','viz','gpu'],enabled:[],absent:[],discoveryError:null};
    try{
      const response=await client.send('Tracing.getCategories');
      if(!Array.isArray(response.categories)||response.categories.some(value=>typeof value!=='string'))throw new Error('Invalid category discovery response');
      metadata.compositor.enabled=metadata.compositor.requested.filter(value=>response.categories.includes(value));
      metadata.compositor.absent=metadata.compositor.requested.filter(value=>!response.categories.includes(value));
      categories.push(...metadata.compositor.enabled);
    }catch(error){metadata.compositor.discoveryError=String(error);}
    metadata.compositor.interpretation='Availability does not guarantee presentation events. Discovery failure leaves availability unknown. Partial traces cannot establish missing work as zero.';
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
      return metadata;
    })();
    return finishPromise;
  }};
}
