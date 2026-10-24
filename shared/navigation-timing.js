// Local diagnostic metadata only. No sequence, public/private IDs or upload API.
const stages=['intent','cache-lookup-start','cache-lookup-end','request-queued',
  'network-start','network-end','decode-start','decode-end','exact-bases',
  'base-picking-ready','critical-frame-start','critical-frame-end','enabled-layers-complete'];
const categories={
  lodFrom:['genome','chromosome','sequence','unavailable'],
  lodTo:['genome','chromosome','sequence','unavailable'],
  device:['desktop-reference','other','unavailable'],
  network:['local-cache','controlled-fast','controlled-slow','unavailable'],
  source:['ucsc-reference','hub-reference','custom-working','unavailable'],
};
const pairs={
  'cache-lookup-end':'cache-lookup-start','network-end':'network-start',
  'decode-end':'decode-start','critical-frame-end':'critical-frame-start',
  'base-picking-ready':'exact-bases',
};
const frozen=value=>Object.freeze(value);
function segmentsOf(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))return null;
  const descriptors=Object.getOwnPropertyDescriptors(value),keys=Reflect.ownKeys(descriptors);
  if(keys.some(key=>typeof key!=='string'||!Object.hasOwn(categories,key)&&key!=='intervalSize'||!Object.hasOwn(descriptors[key],'value')))return null;
  if(!Number.isSafeInteger(descriptors.intervalSize?.value)||descriptors.intervalSize.value<=0)return null;
  const result={intervalSize:descriptors.intervalSize.value};
  for(const [key,allowed] of Object.entries(categories)){
    const item=descriptors[key]?.value??'unavailable';
    if(!allowed.includes(item))return null;
    result[key]=item;
  }
  return frozen({...result,cache:'unavailable'});
}
function counters(){return {intents:0,completed:0,cancelled:0,retired:0,obsoleteCompletions:0,
  cacheHits:0,cacheMisses:0,cacheUnavailable:0,droppedSamples:0,refusedIntents:0,
  rejectedEvents:0,clockFailures:0,observerFailures:0,suppressedNotifications:0};}

export function createNavigationTimingRecorder({now=()=>performance.now(),maxSamples=128,onRecord=null}={}){
  if(typeof now!=='function'||!Number.isSafeInteger(maxSamples)||maxSamples<=0||onRecord!==null&&typeof onRecord!=='function')throw TypeError('Explicit bounded navigation diagnostics configuration required');
  let owner=null,disposed=false,records=new Map(),counts=counters(),lastTime=null,notifying=false;
  function time(){
    try{const value=now();if(!Number.isFinite(value)||value<0||lastTime!==null&&value<lastTime)throw Error();lastTime=value;return value;}
    catch{counts.clockFailures++;return null;}
  }
  const active=handle=>{const entry=records.get(handle);return !disposed&&entry?.owner===owner?entry:null;};
  const difference=(entry,end,start='intent')=>entry.stages[end]===null||entry.stages[start]===null?null:entry.stages[end]-entry.stages[start];
  function sample(entry){
    return frozen({segments:entry.segments,status:entry.status,endedAtMs:entry.endedAtMs,
      stages:frozen({...entry.stages}),obsoleteCompletions:entry.obsoleteCompletions,
      durations:frozen({cacheLookup:difference(entry,'cache-lookup-end','cache-lookup-start'),
        queue:difference(entry,'network-start','request-queued'),network:difference(entry,'network-end','network-start'),
        decode:difference(entry,'decode-end','decode-start'),firstExactBases:difference(entry,'exact-bases'),
        basePicking:difference(entry,'base-picking-ready'),criticalFrame:difference(entry,'critical-frame-end','critical-frame-start'),
        enabledLayers:difference(entry,'enabled-layers-complete')})});
  }
  function notify(entry,stage,elapsedMs){
    if(!onRecord)return;
    const capturedCounts=counts;
    if(notifying){capturedCounts.suppressedNotifications++;return;}
    notifying=true;
    try{
      const observed=onRecord(frozen({stage,elapsedMs,sample:sample(entry)}));
      if(observed&&typeof observed.then==='function')Promise.resolve(observed).catch(()=>{capturedCounts.observerFailures++;});
    }
    catch{capturedCounts.observerFailures++;}
    finally{notifying=false;}
  }
  function activate(){
    if(disposed)return null;
    records.clear();records=new Map();counts=counters();owner=frozen({});return owner;
  }
  function begin(expectedOwner,metadata){
    if(disposed||!owner||owner!==expectedOwner)return null;
    let segments;
    try{segments=segmentsOf(metadata);}catch{segments=null;}
    if(!segments){counts.refusedIntents++;return null;}
    if(records.size>=maxSamples){
      const removable=[...records].find(([,entry])=>entry.status!=='active');
      if(!removable){counts.refusedIntents++;return null;}
      records.delete(removable[0]);counts.droppedSamples++;
    }
    const started=time();if(started===null){counts.refusedIntents++;return null;}
    const handle=frozen({}),entry={owner,segments,started,status:'active',endedAtMs:null,
      cacheObserved:false,obsoleteCompletions:0,stages:Object.fromEntries(stages.map(stage=>[stage,null]))};
    entry.stages.intent=0;records.set(handle,entry);counts.intents++;notify(entry,'intent',0);return handle;
  }
  function mark(handle,stage){
    const entry=active(handle);
    if(!entry||entry.status!=='active')return false;
    if(!stages.includes(stage)||entry.stages[stage]!==null||pairs[stage]&&entry.stages[pairs[stage]]===null){counts.rejectedEvents++;return false;}
    const observed=time();if(observed===null||!Number.isFinite(observed-entry.started))return false;
    const elapsed=observed-entry.started;entry.stages[stage]=elapsed;
    notify(entry,stage,elapsed);return true;
  }
  // Closing measurement is explicit, independent of biological/data/paint marks.
  // A completed record can still contain unavailable milestones, never false0.
  function finalize(handle){
    const entry=active(handle);
    if(!entry||entry.status!=='active')return false;
    const observed=time();entry.status='completed';
    entry.endedAtMs=observed===null?null:observed-entry.started;counts.completed++;
    notify(entry,'finalized',entry.endedAtMs);return true;
  }
  function cacheOutcome(handle,outcome){
    const entry=active(handle);
    if(!entry||entry.status!=='active'||entry.cacheObserved||!['hit','miss','unavailable'].includes(outcome))return false;
    entry.cacheObserved=true;entry.segments=frozen({...entry.segments,cache:outcome==='hit'?'warm':outcome==='miss'?'cold':'unavailable'});
    counts[outcome==='hit'?'cacheHits':outcome==='miss'?'cacheMisses':'cacheUnavailable']++;
    notify(entry,'cache-'+outcome,null);return true;
  }
  function retire(handle,reason){
    const entry=active(handle);
    if(!entry||entry.status!=='active'||!['cancelled','obsolete'].includes(reason))return false;
    const observed=time();entry.status=reason==='cancelled'?'cancelled':'retired';
    entry.endedAtMs=observed===null?null:observed-entry.started;counts[reason==='cancelled'?'cancelled':'retired']++;
    notify(entry,entry.status,entry.endedAtMs);return true;
  }
  function obsoleteCompletion(handle){
    const entry=active(handle);
    if(!entry||!['cancelled','retired'].includes(entry.status))return false;
    entry.obsoleteCompletions++;counts.obsoleteCompletions++;notify(entry,'obsolete-completion',null);return true;
  }
  function snapshot(expectedOwner){
    if(disposed||!owner||owner!==expectedOwner)return frozen({status:'unavailable'});
    const denominator=counts.cacheHits+counts.cacheMisses;
    return frozen({status:'ready',samples:frozen([...records.values()].map(sample)),counters:frozen({...counts}),
      maxSamples,cacheHitRate:denominator?counts.cacheHits/denominator:null,
      recordingComplete:!counts.droppedSamples&&!counts.refusedIntents&&!counts.clockFailures&&!counts.observerFailures&&!counts.suppressedNotifications,
      countsAreLowerBounds:!!counts.droppedSamples||!!counts.refusedIntents,
      longTasks:frozen({status:'unavailable',count:null}),scope:'Local diagnostic stage records; no paint, device, network or acceptance guarantee'});
  }
  function dispose(){disposed=true;records.clear();owner=null;}
  return {activate,begin,mark,finalize,cacheOutcome,retire,obsoleteCompletion,snapshot,dispose};
}
