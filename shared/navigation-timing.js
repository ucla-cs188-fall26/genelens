// Local diagnostic metadata only. No sequence, public/private IDs or upload API.
import {referenceTimingNow} from './reference-timing-observer.js';
import {readReferenceTimingPlan,referenceTimingPlanMatches} from './reference-sequence-store.js';
import {createRequiredReferenceTiming} from './reference-required-timing.js';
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

export function createNavigationTimingRecorder({now=referenceTimingNow,maxSamples=128,onRecord=null}={}){
  if(typeof now!=='function'||!Number.isSafeInteger(maxSamples)||maxSamples<=0||onRecord!==null&&typeof onRecord!=='function')throw TypeError('Explicit bounded navigation diagnostics configuration required');
  let owner=null,disposed=false,records=new Map(),counts=counters(),lastTime=null,notifying=false,longTaskWindow=null;
  const emptyLongTasks=()=>({count:0,totalOverlapMs:0,maxOverlapMs:0});
  function time(){
    try{const value=now();if(!Number.isFinite(value)||value<0||lastTime!==null&&value<lastTime)throw Error();lastTime=value;return value;}
    catch{counts.clockFailures++;return null;}
  }
  const active=handle=>{const entry=records.get(handle);return !disposed&&entry?.owner===owner?entry:null;};
  const difference=(entry,end,start='intent')=>entry.stages[end]===null||entry.stages[start]===null?null:entry.stages[end]-entry.stages[start];
  function sample(entry){
    return frozen({segments:entry.segments,status:entry.status,endedAtMs:entry.endedAtMs,
      stages:frozen({...entry.stages}),obsoleteCompletions:entry.obsoleteCompletions,enabledLayerCompletion:entry.enabledLayerCompletion??null,requiredReference:entry.requiredReference??null,
      longTasks:entry.longTasks?frozen({...entry.longTasks,countsAreLowerBounds:true,scope:'Time overlap with observed navigation windows; no causal or app-origin attribution'}):null,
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
    if(longTaskWindow)longTaskWindow.live=false;longTaskWindow=null;
    for(const entry of records.values())entry.requiredCollector?.dispose();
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
      cacheObserved:false,obsoleteCompletions:0,longTasks:longTaskWindow?.live?emptyLongTasks():null,stages:Object.fromEntries(stages.map(stage=>[stage,null]))};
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
  function markEnabledLayers(handle,value){
    const entry=active(handle);if(!entry||entry.status!=='active'||entry.stages['enabled-layers-complete']!==null||!value||!Number.isSafeInteger(value.enabledCount)||value.enabledCount<0||value.empty!==(value.enabledCount===0))return false;
    entry.enabledLayerCompletion=frozen({enabledCount:value.enabledCount,empty:value.empty});
    if(mark(handle,'enabled-layers-complete'))return true;entry.enabledLayerCompletion=null;return false;
  }
  // These observers carry one opaque consumer generation. Only the actual store
  // can brand a matching same-clock plan; copied snapshots cannot supply times.
  function referenceObservers(handle){
    const entry=active(handle);if(!entry||entry.status!=='active')return null;
    if(entry.referenceObservers)return entry.referenceObservers;
    const generation=frozen({}),current=()=>active(handle)===entry&&entry.status==='active';
    const collector=createRequiredReferenceTiming({readPlan:readReferenceTimingPlan,isCurrent:current});
    entry.requiredCollector=collector;let plan=null,measurement=null,bound=false;
    const relative=window=>window===null?null:window.start<entry.started?null:frozen({start:window.start-entry.started,end:window.end-entry.started,duration:window.duration});
    const publish=()=>{
      if(!current())return;
      const value=collector.snapshot(measurement);
      if(value.status==='unavailable'){entry.requiredReference=frozen({status:'unavailable',reason:'required-plan-retired'});return;}
      const windows=frozen(Object.fromEntries(Object.entries(value.windows).map(([key,value])=>[key,relative(value)]))),winningWindows=frozen(Object.fromEntries(Object.entries(value.winningWindows).map(([key,value])=>[key,relative(value)])));
      const negative=Object.keys(windows).some(key=>value.windows[key]!==null&&windows[key]===null||value.winningWindows[key]!==null&&winningWindows[key]===null);
      entry.requiredReference=frozen({...value,windows,winningWindows,...(negative?{status:'invalid',reason:'physical-time-before-intent',recordingComplete:false,winningRecordingComplete:false}:{})});
      notify(entry,'required-reference',null);
    };
    entry.referenceObservers=frozen({generation,
      onTiming(stage){if(!current()||typeof stage!=='string')return;if(stage==='cache-lookup-start'||stage==='cache-lookup-end')mark(handle,stage);else if(stage.startsWith('cache-'))cacheOutcome(handle,stage.slice(6));},
      onTimingPlan(value){
        if(!current()||bound)return;bound=true;
        if(!referenceTimingPlanMatches(value,now,generation)){entry.requiredReference=frozen({status:'unavailable',reason:'clock-or-generation-mismatch'});return;}
        plan=value;measurement=collector.begin(generation,plan);publish();
      },
      onPhysicalTiming(value,token,stage,atMs){if(!current()||value!==plan||!measurement)return;collector.observe(measurement,token,stage,atMs);publish();},
    });return entry.referenceObservers;
  }
  // Closing measurement is explicit, independent of biological/data/paint marks.
  // A completed record can still contain unavailable milestones, never false0.
  function finalize(handle){
    const entry=active(handle);
    if(!entry||entry.status!=='active')return false;
    const observed=time();entry.status='completed';
    entry.endedAtMs=observed===null?null:observed-entry.started;counts.completed++;
    entry.requiredCollector?.dispose();entry.requiredCollector=null;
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
    entry.requiredCollector?.dispose();entry.requiredCollector=null;
    notify(entry,entry.status,entry.endedAtMs);return true;
  }
  function obsoleteCompletion(handle){
    const entry=active(handle);
    if(!entry||!['cancelled','retired'].includes(entry.status))return false;
    entry.obsoleteCompletions++;counts.obsoleteCompletions++;notify(entry,'obsolete-completion',null);return true;
  }
  // Native observations may arrive after finalize/retire. Match their physical
  // time only to the original bounded records, never to the latest view alone.
  function longTaskObserver(expectedOwner,{clock,startedAt}={}){
    if(disposed||!owner||expectedOwner!==owner||clock!==now||!Number.isFinite(startedAt)||startedAt<0)return null;
    if(longTaskWindow)longTaskWindow.live=false;
    const window={owner,startedAt,live:true};longTaskWindow=window;
    for(const entry of records.values())if(entry.owner===owner&&(entry.status==='active'||entry.endedAtMs!==null&&entry.started+entry.endedAtMs>startedAt))entry.longTasks??=emptyLongTasks();
    return frozen({onTask(start,duration){
      if(disposed||!window.live||longTaskWindow!==window||owner!==window.owner||!Number.isFinite(start)||start<startedAt||!Number.isFinite(duration)||duration<50||!Number.isFinite(start+duration))return false;
      for(const entry of records.values()){
        if(entry.owner!==owner||entry.status!=='active'&&entry.endedAtMs===null)continue;
        const end=entry.status==='active'?Infinity:entry.started+entry.endedAtMs;
        const overlap=Math.min(start+duration,end)-Math.max(start,entry.started);
        if(overlap<=0)continue;
        const value=entry.longTasks??=emptyLongTasks();
        if(!Number.isSafeInteger(value.count+1)||!Number.isFinite(value.totalOverlapMs+overlap))throw Error('Long-task aggregate unavailable.');
        value.count++;value.totalOverlapMs+=overlap;value.maxOverlapMs=Math.max(value.maxOverlapMs,overlap);
      }
      return true;
    },dispose(){window.live=false;if(longTaskWindow===window)longTaskWindow=null;}});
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
  function dispose(){disposed=true;if(longTaskWindow)longTaskWindow.live=false;longTaskWindow=null;for(const entry of records.values())entry.requiredCollector?.dispose();records.clear();owner=null;}
  function readiness(handle){const entry=active(handle);return !!entry&&['active','completed'].includes(entry.status)&&entry.stages['exact-bases']!==null&&entry.stages['base-picking-ready']!==null;}
  return {activate,begin,readiness,markEnabledLayers,mark,referenceObservers,finalize,cacheOutcome,retire,obsoleteCompletion,longTaskObserver,snapshot,dispose};
}
