import {createHash} from 'node:crypto';

// Source authoring only. Nothing is generated, aggregated or timed on import.
export const DENSE_PROFILE=Object.freeze({
  schema:'biolens-inherited-dense-benchmark/1',id:'spec2-dense-simulated-v1',seed:20261019,
  sequenceLength:100000,sourceFeatures:100000,evidenceLayers:3,projectAnnotations:1000,
  baseView:Object.freeze({center:50000,span:200}),locusView:Object.freeze({center:50000,span:100000}),
  sustainedMilliseconds:600000,sustainedSteps:600,nominalStepMilliseconds:1000,
  network:Object.freeze({downloadBitsPerSecond:50000000,uploadBitsPerSecond:50000000,latencyMilliseconds:40}),
  targets:Object.freeze({pointerKeyP95Milliseconds:50,editDiffP95Milliseconds:100,degradedFrameP95Milliseconds:33,
    normalAnimationFps:60,demoWarmMilliseconds:2000,demoColdMilliseconds:4000}),
  classification:'SIMULATED numerical fixture; not biological observations or validated predictions',
});
export const DENSE_LAYERS=Object.freeze([
  Object.freeze({id:'dense-simulated-acetylation',kind:'acetylation',type:'wig',count:33334}),
  Object.freeze({id:'dense-simulated-accessibility',kind:'custom',type:'bigWig',count:33333}),
  Object.freeze({id:'dense-simulated-intervals',kind:'custom',type:'bed',count:33333}),
]);
const integer=(value,max,label)=>{if(!Number.isSafeInteger(value)||value<0||value>=max)throw Error(`Literal bounded ${label} required`);return value;};
const padded=value=>String(value).padStart(6,'0');
const valueAt=index=>{let word=Math.imul((index+1)^DENSE_PROFILE.seed,1597334677)>>>0;word=(word^(word>>>16))>>>0;return (word%2001-1000)/100;};

export function denseFeatureAt(index){
  integer(index,DENSE_PROFILE.sourceFeatures,'source row');
  const layer=DENSE_LAYERS[index%3],start=Math.floor(index/4)*4,end=Math.min(DENSE_PROFILE.sequenceLength,start+4+(index%7)*4);
  return {id:`dense-v1:feature:${padded(index)}`,start,end,name:`SIMULATED source row ${index}`,strand:'.',
    value:layer.type==='bed'||index%113===0?null:valueAt(index),
    sourceRecordId:`dense-v1:feature:${padded(index)}`,sourceTrack:layer.id,sourceVersion:DENSE_PROFILE.id,
    description:DENSE_PROFILE.classification};
}
export function* denseSourceRows(){for(let index=0;index<DENSE_PROFILE.sourceFeatures;index++)yield denseFeatureAt(index);}
export function* denseLayerRows(layerIndex){
  integer(layerIndex,3,'layer index');
  for(let index=layerIndex;index<DENSE_PROFILE.sourceFeatures;index+=3)yield denseFeatureAt(index);
}
export function denseAnnotationAt(index){
  integer(index,DENSE_PROFILE.projectAnnotations,'annotation');
  const start=index*100+index%5;
  return {id:`dense-v1:annotation:${padded(index)}`,kind:'highlight',start,end:Math.min(100000,start+5),
    label:`SIMULATED project annotation ${index}`,color:'#66dfb1',strand:'+',hidden:false,status:'open'};
}
export function denseVisibleAnnotationIds({center,span}){
  if(!Number.isFinite(center)||!Number.isFinite(span)||span<=0)throw Error('Finite explicit view required');
  const min=center-span/2,max=center+span/2;
  return Array.from({length:DENSE_PROFILE.projectAnnotations},(_,index)=>denseAnnotationAt(index))
    .filter(annotation=>annotation.end>min&&annotation.start<max).map(annotation=>annotation.id);
}
export function denseSequence(){return 'ACGT'.repeat(DENSE_PROFILE.sequenceLength/4);}

/** Deterministic simulated tile payload; not a production HTTP provider. */
export function denseEvidencePage(layerIndex,{start,end}){
  integer(layerIndex,3,'layer index');
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>DENSE_PROFILE.sequenceLength)throw Error('Bounded nonempty source tile required');
  // All source starts are floor(index/4)*4 and maximum length is28. Include
  // left-overlapping rows, not merely rows whose start falls inside this tile.
  const first=Math.max(0,Math.floor((start-28)/4)*4);
  const last=Math.min(DENSE_PROFILE.sourceFeatures,Math.ceil(end/4)*4);
  const features=[];
  for(let index=first+(layerIndex-first%3+3)%3;index<last;index+=3){
    const feature=denseFeatureAt(index);
    if(feature.end>start&&feature.start<end)features.push(feature);
  }
  return {...DENSE_LAYERS[layerIndex],features,status:features.length?'complete':'empty',
    sourceVersion:DENSE_PROFILE.id,sourceVersions:[DENSE_PROFILE.id],versionStatus:'consistent',
    classification:DENSE_PROFILE.classification,
    completeness:{complete:true,returned:features.length,countsAreLowerBounds:false},
    sourceInventoryCount:DENSE_LAYERS[layerIndex].count,sourceTile:{start,end}};
}

/** Future author explicitly invokes this; never imports pre-aggregated rows as source. */
export function denseSourceManifest(){
  const hash=createHash('sha256'),layerHashes=DENSE_LAYERS.map(()=>createHash('sha256'));
  const counts=[0,0,0];let total=0;
  for(const feature of denseSourceRows()){
    const bytes=JSON.stringify(feature)+'\n';hash.update(bytes);layerHashes[total%3].update(bytes);counts[total%3]++;total++;
  }
  const annotations=Array.from({length:1000},(_,index)=>denseAnnotationAt(index));
  return {schema:'biolens-inherited-dense-source-manifest/1',profile:DENSE_PROFILE,
    serialization:'UTF-8 JSON.stringify fixed generator property order, LF after each original source row; raw source order0..99999',
    sourceRecords:total,sourceSha256:hash.digest('hex'),
    layers:DENSE_LAYERS.map((layer,index)=>({...layer,sourceRecords:counts[index],sourceSha256:layerHashes[index].digest('hex')})),
    annotationCount:annotations.length,annotationSha256:createHash('sha256').update(JSON.stringify(annotations)).digest('hex'),
    baseViewVisibleAnnotationIds:denseVisibleAnnotationIds(DENSE_PROFILE.baseView),
    sequenceSha256:createHash('sha256').update(denseSequence()).digest('hex'),
    dataStatus:'complete SIMULATED fixed source inventory; runtime retrieval/aggregation completion must be separately measured'};
}

/** These are semantic targets for trusted-input driver, not direct state injections. */
export function denseSustainedTargetAt(index){
  integer(index,DENSE_PROFILE.sustainedSteps,'sustained step');
  const spans=[200,400,800,1600,3200,6400,12800,25600,51200,100000],span=spans[index%spans.length];
  const travel=100000-span,center=span/2+(travel?index*1733%travel:0);
  return {index,nominalAtMilliseconds:index*1000,center,span,
    panAndZoom:true,sourceStatus:'SIMULATED target; actual input/view/cache/resource observations required'};
}
export function denseNetworkCondition(cacheState){
  if(!['warm','cold'].includes(cacheState))throw Error('Separate explicit warm/cold run required');
  return {cacheState,offline:false,latency:40,downloadThroughput:50000000/8,uploadThroughput:50000000/8,
    targetMilliseconds:cacheState==='warm'?2000:4000,
    limitation:'CDP network profile is a controlled request simulation, not minimum-device or photon certification'};
}
