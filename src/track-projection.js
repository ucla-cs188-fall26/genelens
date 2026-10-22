/** A bounded display projection; original signal records remain inspectable. */
import {finiteSignal} from '../shared/evidence.js';
import { summarizeEvidence } from '../shared/evidence-viewport.js';
import {evidenceOverlaps} from '../shared/evidence-boundary.js';
export function projectIntervals(features,min,max,bins=140,{sourceEnd=null}={}) {
  if(features.length<=bins)return features;
  return summarizeEvidence(features,Math.floor(min),Math.ceil(max),'interval',bins,{sourceEnd}).bins.filter(bin=>bin.recordCount).map(bin=>({
    id:`summary:${bin.start}:${bin.end}`,start:bin.start,end:bin.end,name:`${bin.recordCount} observed records`,value:null,strand:'.',geometry:'summary',
    description:`Observed-record density summary; ${bin.boundaryCount} boundary events, ${bin.intervalCount} overlapping intervals; ${bin.coveredBases} covered bases, ${bin.unobservedBases} unobserved bases. Events cover zero bases. Not a gene, assay measurement, or inferred absence.`,
    details:{aggregation:{method:'overlapping-record-count',count:bin.recordCount,boundaryCount:bin.boundaryCount,intervalCount:bin.intervalCount,coveredBases:bin.coveredBases,originalFeatures:features.filter(feature=>evidenceOverlaps(feature,bin.start,bin.end,sourceEnd))}},
  }));
}
export function isSignalTrack(track) {
  return /wig/i.test(track.type || "") || ["conservation", "acetylation"].includes(track.kind);
}
export function lockedSignalRange(track) {
  const range = track?.scaleLock;
  return Array.isArray(range) && range.length === 2 && range.every(Number.isFinite) && range[0] <= 0 && range[1] >= 0 && range[0] < range[1] ? range : null;
}
export function signalMaximum(features, track) {
  const locked = lockedSignalRange(track);
  if (locked) return Math.max(Math.abs(locked[0]), Math.abs(locked[1]));
  return features.reduce((maximum,feature)=>Math.max(maximum,Math.abs(finiteSignal(feature.value)||0)),1);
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
  if (features.length <= bins) return features;
  const projected = new Map();
  let run=0,previousEnd=-Infinity,previousBucket=-1,previousMissing=false;
  for (const feature of [...features].sort((a,b)=>a.start-b.start||a.end-b.end)) {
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
  return [...projected.values()].map(bin=>{const values=bin.members.map(f=>finiteSignal(f.value)).filter(v=>v!==null);return ({...bin.primary,value:finiteSignal(bin.primary.value),start:bin.start,end:bin.end,
    description:`Signed absolute extremum per viewport bin; ${bin.members.length} original features. Gaps are unavailable. ${bin.primary.description||""}`,
    details:{...bin.primary.details,aggregation:{method:"signed-absolute-extremum",viewportBins:bins,count:bin.members.length,minimum:values.length?values.reduce((a,b)=>Math.min(a,b)):null,maximum:values.length?values.reduce((a,b)=>Math.max(a,b)):null,missingCount:bin.members.length-values.length,originalFeatures:bin.members}},
  });});
}
