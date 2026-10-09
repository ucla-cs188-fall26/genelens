// Diagnostic only. CDP stream limits are distinct from browser trace-buffer
// capacity; partial streams are attached as bytes, never advertised as JSON.
export async function startTimelineCapture(page,testInfo,{maxBytes=20*1024*1024}={}){
  const client=await page.context().newCDPSession(page);
  const categories=['devtools.timeline','blink.user_timing','input','latencyInfo',
    'disabled-by-default-devtools.timeline','disabled-by-default-devtools.timeline.frame'];
  const metadata={enabled:true,targetCertification:false,categories,maxBytes,
    clockDomains:'Trace timestamps are Chromium monotonic microseconds; browser operation fields are performance.now milliseconds. Correlate named User Timing marks; do not assume identical origins.',
    limitations:'Instrumentation changes timing. Begin/verified markers bracket automation checks, not photon presentation. Trace rendering/compositor events describe browser work, not measured screen photons.'};
  let finishPromise;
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
