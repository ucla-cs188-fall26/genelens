// Browser-only, bounded, read-only observer. Missing Event Timing is UNKNOWN,
// never zero: Chromium suppresses entries below its reporting threshold.
export function installNavigationInputObservation(){
 const state={supported:PerformanceObserver.supportedEntryTypes.includes('event'),error:null,entries:[],operations:[],dropped:0,limit:256,active:null};
 let observer=null,traceEnabled=false;
 const collect=entries=>{for(const entry of entries){if(!['keydown','keyup'].includes(entry.name))continue;if(state.entries.length===state.limit){state.dropped++;continue;}state.entries.push({name:entry.name,startTime:entry.startTime,duration:entry.duration,processingStart:entry.processingStart,processingEnd:entry.processingEnd,interactionId:entry.interactionId});}};
 if(state.supported)try{observer=new PerformanceObserver((list,_observer,options)=>{if(options?.droppedEntriesCount)state.dropped+=options.droppedEntriesCount;collect(list.getEntries());});observer.observe({type:'event',durationThreshold:16});}catch(error){state.error=String(error);}
 const listener=event=>{if(!state.active||!event.target.closest?.('[aria-label="3D genome viewport"]'))return;if(state.active.events.length===4){state.dropped++;return;}state.active.events.push({name:event.type,at:event.timeStamp,trusted:event.isTrusted});if(traceEnabled)performance.mark('biolens-navigation:'+state.active.id+':'+event.type,{detail:{eventTime:event.timeStamp,trusted:event.isTrusted}});};
 document.addEventListener('keydown',listener,true);document.addEventListener('keyup',listener,true);
 globalThis.navigationInputObservation={enableTrace(){traceEnabled=true;performance.mark('biolens-navigation:clock',{detail:{now:performance.now(),timeOrigin:performance.timeOrigin}});},begin(){if(state.operations.length===32)throw Error('Input observation operation bound exceeded');const operation={id:state.operations.length,begin:performance.now(),end:null,events:[]};state.operations.push(operation);state.active=operation;if(traceEnabled)performance.mark('biolens-navigation:'+operation.id+':begin');},end(){if(state.active){state.active.end=performance.now();if(traceEnabled)performance.mark('biolens-navigation:'+state.active.id+':automation-frames-returned');}state.active=null;},finish(){if(observer){collect(observer.takeRecords());observer.disconnect();}document.removeEventListener('keydown',listener,true);document.removeEventListener('keyup',listener,true);state.active=null;return state;}};
}
export function summarizeNavigationInput(observation){
 const rows=observation.operations.map(operation=>{
  const event=operation.events.find(event=>event.name==='keydown'&&event.trusted);
  const matches=event?observation.entries.filter(entry=>entry.name==='keydown'&&Math.abs(entry.startTime-event.at)<=1):[];
  return {id:operation.id,trustedEvent:!!event,duration:matches.length===1?matches[0].duration:null,status:matches.length===1?'observed':'unavailable-censored-or-missing'};
 });
 const complete=observation.supported&&!observation.error&&!observation.dropped&&rows.length>0&&rows.every(row=>row.duration!==null);
 const values=rows.flatMap(row=>row.duration===null?[]:[row.duration]).sort((a,b)=>a-b);
 return {rows,complete,observedCount:values.length,totalCount:rows.length,p95:complete?values[Math.ceil(values.length*.95)-1]:null,observedSubsetP95:values.length?values[Math.ceil(values.length*.95)-1]:null,thresholdMs:50,qualification:'Event Timing is browser rendering-update latency, quantized by the browser, not screen photon latency. Missing below16ms/censored/undelivered entries cannot be assigned zero or used to claim an input p95 pass. Automation checks and diagnostics dialog time are excluded by matching the exact trusted key timestamp.'};
}
