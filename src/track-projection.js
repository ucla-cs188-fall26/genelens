/** A bounded display projection; original signal records remain inspectable. */
export function isSignalTrack(track) {
  return /wig/i.test(track.type || "") || ["conservation", "acetylation"].includes(track.kind);
}
export function signalMaximum(features) {
  return features.reduce((maximum,feature)=>Number.isFinite(Number(feature.value))?Math.max(maximum,Number(feature.value)):maximum,1);
}
export function normalizedSignal(value, maximum) {
  const number=Number(value);
  return Number.isFinite(number)?Math.max(0,Math.min(1,number/(Number.isFinite(maximum)&&maximum>0?maximum:1))):0;
}
export function projectSignal(features, min, max, bins = 140) {
  if (features.length <= bins) return features;
  const projected = new Map();
  for (const feature of features) {
    const bucket = Math.min(bins-1,Math.max(0,Math.floor((Math.max(min,feature.start)-min)/(max-min)*bins)));
    const bin = projected.get(bucket) || { start:Math.max(min,feature.start),end:Math.min(max,feature.end),members:[],primary:feature };
    bin.start=Math.min(bin.start,Math.max(min,feature.start));
    bin.end=Math.max(bin.end,Math.min(max,feature.end));
    bin.members.push(feature);
    const finiteValue=Number(feature.value),previousValue=Number(bin.primary.value);
    if(Number.isFinite(finiteValue)&&(!Number.isFinite(previousValue)||finiteValue>previousValue))bin.primary=feature;
    projected.set(bucket,bin);
  }
  return [...projected.values()].map(bin=>({...bin.primary,value:Number.isFinite(Number(bin.primary.value))?Number(bin.primary.value):0,start:bin.start,end:bin.end,
    description:`Maximum signal per viewport bin; ${bin.members.length} original features. ${bin.primary.description||""}`,
    details:{...bin.primary.details,aggregation:{method:"maximum",viewportBins:bins,count:bin.members.length,originalFeatures:bin.members}},
  }));
}
