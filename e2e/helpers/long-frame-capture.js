// Self-contained for page.evaluate; injected environment permits deterministic tests.
export function installLongFrameObserver(environment){
 const env=environment||globalThis,limit=1000,nestedLimit=32,stringLimit=1024;
 const report={enabled:true,clock:'performance.now() milliseconds in the benchmark document',timeOrigin:env.performance.timeOrigin??null,startedAt:env.performance.now(),endedAt:null,incomplete:false,limits:{entriesPerType:limit,attributionsPerEntry:nestedLimit,stringCharacters:stringLimit},types:{},errors:[],droppedErrors:0,callbackTimeMs:0,callbacks:0};
 const observers=[];let stopped=false,remainingCharacters=2*1024*1024;report.limits.totalStringCharacters=remainingCharacters;
 function error(value){if(report.errors.length<16)report.errors.push(String(value).slice(0,stringLimit));else report.droppedErrors++;}
 for(const type of ['longtask','long-animation-frame']){
  const state=report.types[type]={supported:false,observing:false,entries:[],droppedEntries:0,droppedAttributions:0,truncatedStrings:0,invalidFields:0,browserDroppedEntries:null,browserDropObservations:[],omittedBrowserDropObservations:0};
  const number=value=>{if(value===undefined)return null;if(typeof value==='number'&&Number.isFinite(value))return value;state.invalidFields++;return null;};
  const string=value=>{if(value===undefined)return null;if(typeof value!=='string'){state.invalidFields++;return null;}const size=Math.min(stringLimit,remainingCharacters);if(value.length>size)state.truncatedStrings++;const copied=value.slice(0,size);remainingCharacters-=copied.length;return copied;};
  function copy(value,numbers,strings){const out={};for(const key of numbers)out[key]=number(value[key]);for(const key of strings)out[key]=string(value[key]);return out;}
  function collect(entries){for(const entry of entries){if(state.entries.length>=limit){state.droppedEntries++;continue;}try{
   const row=copy(entry,['startTime','duration'],['entryType','name']);row.observedAt=env.performance.now();
   if(type==='long-animation-frame')Object.assign(row,copy(entry,['renderStart','styleAndLayoutStart','firstUIEventTimestamp','blockingDuration'],[]));
   const key=type==='longtask'?'attribution':'scripts',items=entry[key];row[key]=[];
   if(Array.isArray(items)){state.droppedAttributions+=Math.max(0,items.length-nestedLimit);for(const item of items.slice(0,nestedLimit))row[key].push(type==='longtask'?copy(item,['startTime','duration'],['name','entryType','containerType','containerSrc','containerId','containerName']):copy(item,['startTime','duration','executionStart','forcedStyleAndLayoutDuration','pauseDuration','sourceCharPosition'],['name','entryType','invoker','invokerType','sourceURL','sourceFunctionName','windowAttribution']));}
   else if(items!==undefined)state.invalidFields++;
   state.entries.push(row);
  }catch(problem){error(problem);state.droppedEntries++;}}}
  try{
   state.supported=Boolean(env.PerformanceObserver?.supportedEntryTypes?.includes(type));
   if(!state.supported){state.unavailableReason='Entry type not supported';continue;}
   const observer=new env.PerformanceObserver((list,_observer,options)=>{if(stopped)return;const before=env.performance.now();report.callbacks++;try{if(Number.isSafeInteger(options?.droppedEntriesCount)&&options.droppedEntriesCount>=0){state.browserDroppedEntries=options.droppedEntriesCount;if(state.browserDropObservations.length<64)state.browserDropObservations.push({observedAt:before,count:options.droppedEntriesCount});else state.omittedBrowserDropObservations++;}collect(list.getEntries());}catch(problem){error(problem);}finally{report.callbackTimeMs+=env.performance.now()-before;}});
   observers.push({observer,state,collect});observer.observe({type,buffered:false});state.observing=true;
  }catch(problem){state.unavailableReason='Observer setup failed';report.incomplete=true;error(problem);}
 }
 const controller={stop(incomplete=false){if(stopped)return report;stopped=true;report.incomplete=report.incomplete||incomplete;for(const {observer,state,collect} of observers){try{collect(observer.takeRecords());}catch(problem){error(problem);report.incomplete=true;}finally{try{observer.disconnect();}catch(problem){error(problem);report.incomplete=true;}state.observing=false;}}report.endedAt=env.performance.now();return report;}};
 env.biolensLongFrameCapture=controller;return {enabled:true,startedAt:report.startedAt};
}

export async function startLongFrameCapture(page,testInfo,{enabled=false}={}){
 if(!enabled)return null;
 await page.evaluate(installLongFrameObserver);
 let result=null;
 return {async stop(incomplete=false){if(result)return result;try{result=await page.evaluate(incomplete=>globalThis.biolensLongFrameCapture.stop(incomplete),incomplete);}catch(error){result={enabled:true,incomplete:true,errors:[String(error)],unavailableReason:'Document observer could not be recovered'};}try{await testInfo.attach('long-frame-observations',{body:Buffer.from(JSON.stringify(result)),contentType:'application/json'});}catch(error){(result.errors??=[]).push(String(error));result.incomplete=true;}return result;}};
}
