/** A bounded display projection; original signal records remain inspectable. */
import {finiteSignal} from '../shared/evidence.js';
export function isSignalTrack(track) {
  return /wig/i.test(track.type || "") || ["conservation", "acetylation"].includes(track.kind);
}
export function signalMaximum(features) {
  return features.reduce((maximum,feature)=>Math.max(maximum,Math.abs(finiteSignal(feature.value)||0)),1);
}
export function normalizedSignal(value, maximum) {
  const number=finiteSignal(value);
  return number===null?null:Math.max(-1,Math.min(1,number/(Number.isFinite(maximum)&&maximum>0?maximum:1)));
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
