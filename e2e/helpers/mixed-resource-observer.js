/** Test-only bounded timer inventory; teardown restores APIs without cancelling app work. */
export function installMixedTimerObserver(){
 const host=globalThis,native={setTimeout:host.setTimeout,setInterval:host.setInterval,clearTimeout:host.clearTimeout,clearInterval:host.clearInterval},active=new Map(),limit=1000;let serial=0,dropped=0,phase='setup',enabled=true;
 function schedule(kind,callback,delay,...args){let handle;const createdAt=performance.now(),origin=String(new Error().stack||'unavailable').split('\n').slice(3,7).join('\n').slice(0,1024),id=++serial;
  const wrapped=(...values)=>{if(kind==='timeout')active.delete(handle);if(typeof callback==='function')callback.apply(host,values);else (0,eval)(String(callback));};
  handle=native[kind==='timeout'?'setTimeout':'setInterval'].call(host,wrapped,delay,...args);
  if(enabled){if(active.size<limit)active.set(handle,{id,kind,createdAt,delay:Number.isFinite(Number(delay))?Math.max(0,Number(delay)):null,earliestDueAt:Number.isFinite(Number(delay))?createdAt+Math.max(0,Number(delay)):null,phase,origin});else dropped++;}return handle;
 }
 host.setTimeout=(...args)=>schedule('timeout',...args);host.setInterval=(...args)=>schedule('interval',...args);
 host.clearTimeout=handle=>{active.delete(handle);native.clearTimeout.call(host,handle);};host.clearInterval=handle=>{active.delete(handle);native.clearInterval.call(host,handle);};
 host.mixedResourceTimers=()=>({timeouts:[...active.values()].filter(row=>row.kind==='timeout').length,intervals:[...active.values()].filter(row=>row.kind==='interval').length,active:[...active.values()].map(row=>({...row})),sampledAt:performance.now(),dropped,limit});
 host.mixedTimerPhase=value=>{phase=String(value).slice(0,100);};
 host.mixedTimerTeardown=()=>{enabled=false;Object.assign(host,native);active.clear();};
}

export function intervalLifetimeComparison(before,after){
 const old=before.active.filter(row=>row.kind==='interval'),now=after.active.filter(row=>row.kind==='interval'),oldIds=new Set(old.map(row=>row.id)),newIds=new Set(now.map(row=>row.id));
 const counts=rows=>{const result={};for(const row of rows){const key=JSON.stringify([row.origin.split('\n')[0],row.delay]);result[key]=(result[key]||0)+1;}return result;},previous=counts(old),current=counts(now);
 return {surviving:now.filter(row=>oldIds.has(row.id)).map(row=>row.id),added:now.filter(row=>!oldIds.has(row.id)),removed:old.filter(row=>!newIds.has(row.id)).map(row=>row.id),growth:Object.entries(current).filter(([key,count])=>count>(previous[key]||0)).map(([origin,count])=>({origin,before:previous[origin]||0,after:count}))};
}

export function mixedResourceTrends(samples){
 const summary=(rows,scope)=>{const first=rows[0],last=rows.at(-1),heap=rows.map(row=>row.heap).filter(Number.isFinite);return {scope,samples:rows.length,heap:{availability:heap.length?'observed-not-GC-normalized':'unavailable',first:first?.heap??null,last:last?.heap??null,sampledPeak:heap.length?Math.max(...heap):null},resources:Object.fromEntries(['geometries','textures','programs'].map(field=>{const values=rows.map(row=>row.resources?.[field]).filter(Number.isFinite);return [field,{first:values[0]??null,last:values.at(-1)??null,sampledPeak:values.length?Math.max(...values):null}];}))};};
 return {allSamples:summary(samples,'All sampled cycles including warmup; not unsampled setup/absolute peak'),byLayout:['studio','immersive'].map(layout=>({layout,warmupSamplesOmitted:2,...summary(samples.filter(row=>row.layout===layout).slice(2),'Post-warmup samples only')}))};
}
