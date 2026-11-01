/** A bounded display projection; original signal records remain inspectable. */
import {finiteSignal} from '../shared/evidence.js';
import { summarizeEvidence,summarizeEvidenceWork } from '../shared/evidence-viewport.js';
import {projectionWorkControl,drainProjectionWork} from '../shared/projection-work.js';
import {evidenceOverlaps} from '../shared/evidence-boundary.js';
export {isSignalTrack} from '../shared/shared-signal-scale.js';
export function projectIntervals(features,min,max,bins=140,{sourceEnd=null}={}) {
  return drainProjectionWork(projectIntervalsWork(features,min,max,bins,{sourceEnd}));
}
function unusualIntervals(features,min,max,bins,sourceEnd){
  return summarizeEvidence(features,Math.floor(min),Math.ceil(max),'interval',bins,{sourceEnd}).bins.filter(bin=>bin.recordCount).map(bin=>Object.freeze({
    id:`summary:${bin.start}:${bin.end}`,start:bin.start,end:bin.end,name:`${bin.recordCount} observed records`,value:null,strand:'.',geometry:'summary',
    description:`Observed-record density summary; ${bin.boundaryCount} boundary events, ${bin.intervalCount} overlapping intervals; ${bin.coveredBases} covered bases, ${bin.unobservedBases} unobserved bases. Events cover zero bases. Not a gene, assay measurement, or inferred absence.`,
    details:{aggregation:{method:'overlapping-record-count',count:bin.recordCount,boundaryCount:bin.boundaryCount,intervalCount:bin.intervalCount,coveredBases:bin.coveredBases,originalFeatures:features.filter(feature=>evidenceOverlaps(feature,bin.start,bin.end,sourceEnd))}},
  }));
}
export function* projectIntervalsWork(features,min,max,bins=140,{sourceEnd=null}={},options={}){
  const control=projectionWorkControl(options);control.check();
  if(features.length<=bins){yield control.flush('projection-fast-path');control.check();return features;}
  // Preserve legacy custom filter/array-like behavior without pretending that
  // arbitrary user callbacks can be cooperatively interrupted.
  if(!Array.isArray(features)||Object.getPrototypeOf(features)!==Array.prototype||Object.hasOwn(features,'filter')){
    yield control.flush('projection-before-atomic');control.check();
    const result=unusualIntervals(features,min,max,bins,sourceEnd);
    yield control.flush('projection-after-atomic');control.check();return result;
  }
  const summary=yield* summarizeEvidenceWork(features,Math.floor(min),Math.ceil(max),'interval',bins,{sourceEnd},options),result=[];
  for(const bin of summary.bins){
    const checkpoint=control.step('projection-interval-members');if(checkpoint){yield checkpoint;control.check();}
    if(!bin.recordCount)continue;
    const members=[];
    // Array.filter skips holes and keeps every original occurrence in order.
    for(let index=0;index<features.length;index++){
      const next=control.step('projection-interval-members');if(next){yield next;control.check();}
      if(index in features&&evidenceOverlaps(features[index],bin.start,bin.end,sourceEnd))members.push(features[index]);
    }
    result.push(Object.freeze({id:`summary:${bin.start}:${bin.end}`,start:bin.start,end:bin.end,name:`${bin.recordCount} observed records`,value:null,strand:'.',geometry:'summary',
      description:`Observed-record density summary; ${bin.boundaryCount} boundary events, ${bin.intervalCount} overlapping intervals; ${bin.coveredBases} covered bases, ${bin.unobservedBases} unobserved bases. Events cover zero bases. Not a gene, assay measurement, or inferred absence.`,
      details:{aggregation:{method:'overlapping-record-count',count:bin.recordCount,boundaryCount:bin.boundaryCount,intervalCount:bin.intervalCount,coveredBases:bin.coveredBases,originalFeatures:members}}}));
  }
  yield control.flush('projection-interval-members');control.check();return result;
}
export function lockedSignalRange(track) {
  const range = track?.scaleLock;
  return Array.isArray(range) && range.length === 2 && range.every(Number.isFinite) && range[0] <= 0 && range[1] >= 0 && range[0] < range[1] ? range : null;
}
export function signalMaximum(features, track) {
  return drainProjectionWork(signalMaximumWork(features,track));
}
export function* signalMaximumWork(features,track,options={}){
  const control=projectionWorkControl(options);control.check();
  const locked = lockedSignalRange(track);
  if(locked){yield control.flush('projection-fast-path');control.check();return Math.max(Math.abs(locked[0]),Math.abs(locked[1]));}
  if(!Array.isArray(features)||Object.getPrototypeOf(features)!==Array.prototype||Object.hasOwn(features,'reduce')){
    const result=features.reduce((maximum,feature)=>Math.max(maximum,Math.abs(finiteSignal(feature.value)||0)),1);
    yield control.flush('projection-after-atomic');control.check();return result;
  }
  let maximum=1;
  for(let index=0;index<features.length;index++){
    const checkpoint=control.step('projection-signal-maximum');if(checkpoint){yield checkpoint;control.check();}
    if(index in features)maximum=Math.max(maximum,Math.abs(finiteSignal(features[index].value)||0));
  }
  yield control.flush('projection-signal-maximum');control.check();return maximum;
}
export function normalizedSignal(value, maximum, track) {
  const number=finiteSignal(value);
  const locked = lockedSignalRange(track);
  const clipped = locked && number !== null ? Math.max(locked[0], Math.min(locked[1], number)) : number;
  return number===null?null:Math.max(-1,Math.min(1,clipped/(Number.isFinite(maximum)&&maximum>0?maximum:1)));
}
export function signalScaleLabel(track, maximum) {
  const locked = lockedSignalRange(track);
  return locked ? `${locked[0]} to ${locked[1]} (locked; out-of-range values clipped)` : `+/-${maximum} (automatic)`;
}
export function projectSignal(features, min, max, bins = 140) {
  return drainProjectionWork(projectSignalWork(features,min,max,bins));
}
export function* projectSignalWork(features,min,max,bins=140,options={}){
  const control=projectionWorkControl(options);control.check();
  if(features.length<=bins){yield control.flush('projection-fast-path');control.check();return features;}
  const projected = new Map();
  let run=0,previousEnd=-Infinity,previousBucket=-1,previousMissing=false;
  // Native stable sort remains atomic; ownership is checked on both sides.
  yield control.flush('projection-before-sort');control.check();
  for (const feature of [...features].sort((a,b)=>a.start-b.start||a.end-b.end)) {
    const checkpoint=control.step('projection-signal-group');if(checkpoint){yield checkpoint;control.check();}
    const bucket = Math.min(bins-1,Math.max(0,Math.floor((Math.max(min,feature.start)-min)/(max-min)*bins)));
    const missing=finiteSignal(feature.value)===null;
    if(bucket!==previousBucket||feature.start>previousEnd||missing!==previousMissing)run++;
    const key=`${bucket}:${run}`;
    const bin = projected.get(key) || { start:Math.max(min,feature.start),end:Math.min(max,feature.end),members:[],primary:feature };
    bin.start=Math.min(bin.start,Math.max(min,feature.start));
    bin.end=Math.max(bin.end,Math.min(max,feature.end));
    bin.members.push(feature);
    const finiteValue=finiteSignal(feature.value),previousValue=finiteSignal(bin.primary.value);
    if(finiteValue!==null&&(previousValue===null||Math.abs(finiteValue)>Math.abs(previousValue)))bin.primary=feature;
    projected.set(key,bin);previousBucket=bucket;previousEnd=Math.max(previousEnd,feature.end);previousMissing=missing;
  }
  const result=[];
  for(const bin of projected.values()){
    let count=0,minimum=null,maximum=null;
    for(const feature of bin.members){
      const checkpoint=control.step('projection-signal-members');if(checkpoint){yield checkpoint;control.check();}
      const value=finiteSignal(feature.value);
      if(value!==null){minimum=count?Math.min(minimum,value):value;maximum=count?Math.max(maximum,value):value;count++;}
    }
    result.push(Object.freeze({...bin.primary,value:finiteSignal(bin.primary.value),start:bin.start,end:bin.end,
    description:`Signed absolute extremum per viewport bin; ${bin.members.length} original features. Gaps are unavailable. ${bin.primary.description||""}`,
    details:{...bin.primary.details,aggregation:{method:"signed-absolute-extremum",viewportBins:bins,count:bin.members.length,minimum,maximum,missingCount:bin.members.length-count,originalFeatures:bin.members}},
    }));
  }
  yield control.flush('projection-signal-members');control.check();return result;
}
