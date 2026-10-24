import { finiteSignal } from './evidence.js';
import {evidenceOverlaps,isEvidenceBoundary} from './evidence-boundary.js';
import {projectionWorkControl,drainProjectionWork} from './projection-work.js';

// Stable power-of-two tiles cover the entire viewport and a bounded pan margin.
// Request count stays bounded even at chromosome scale; bases need not be loaded.
export function evidenceTiles(center, span, chromosomeSize = 5e9) {
  const width = Math.max(1024, 2 ** Math.ceil(Math.log2(Math.max(1, span) / 2)));
  const min = Math.max(0, Math.floor(center - span / 2));
  const max = Math.min(chromosomeSize, Math.ceil(center + span / 2));
  const first = Math.max(0, Math.floor(min / width) - 1);
  const last = Math.min(Math.ceil(chromosomeSize / width) - 1, Math.floor(Math.max(min, max - 1) / width) + 1);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => ({ start: (first + i) * width, end: Math.min(chromosomeSize, (first + i + 1) * width) }));
}

export function mergeEvidenceTiles(intent, tiles, pages, viewport) {
  const features = new Map(), coverage = [];
  for (let i = 0; i < tiles.length; i++) {
    const page = pages[i];
    coverage.push({ ...tiles[i], status: page?.status || 'loading', complete: Boolean(page && ['ready','complete','empty'].includes(page.status) && page.completeness?.complete !== false), error: page?.error || page?.completionError || null });
    for (const feature of page?.features || []) features.set(feature.id || JSON.stringify(feature), feature);
  }
  const relevant = coverage.filter(tile => tile.end > viewport.start && tile.start < viewport.end);
  const relevantPages=pages.filter((page,i)=>tiles[i].end>viewport.start&&tiles[i].start<viewport.end);
  const versions=new Set(relevantPages.flatMap(page=>[...(Array.isArray(page?.sourceVersions)?page.sourceVersions:[]),page?.sourceVersion]).filter(version=>version&&version!=='not supplied'));
  const unverified=relevantPages.some(page=>!page||page.versionStatus==='unverified'||!page.sourceVersion||page.sourceVersion==='not supplied');
  const conflicting=versions.size>1||relevantPages.some(page=>page?.versionStatus==='conflicting');
  const complete = relevant.every(tile => tile.complete)&&!conflicting;
  const allFeatures = [...features.values()].filter(feature=>evidenceOverlaps(feature,viewport.start,viewport.end,viewport.sourceEnd)).sort((a,b) => a.start-b.start || a.end-b.end);
  const first = pages.find(Boolean) || {};
  return { ...first, ...intent, features: allFeatures,
    truncated:!complete,error:complete?null:first.error||null,sourceVersion:versions.size===1&&!unverified&&!conflicting?[...versions][0]:'not supplied',sourceVersions:[...versions],versionStatus:conflicting?'conflicting':unverified?'unverified':'consistent',
    status: complete ? (allFeatures.length ? 'complete' : 'empty') : relevant.some(tile => tile.status === 'retrying') ? 'retrying' : pages.some(page => page?.features?.length) || relevant.some(tile => tile.status === 'partial') ? 'partial' : relevant.some(tile => tile.status === 'loading') ? 'loading' : relevant.every(tile=>['unsupported','unavailable'].includes(tile.status))?'unavailable':'failed',
    completeness: { complete, tiles: coverage, returned: allFeatures.length, countsAreLowerBounds: !complete&&!conflicting, limitation: complete ? null : conflicting?'Source versions differ between tiles; this is not a coherent snapshot. Retry to refresh.':'Some viewport tiles remain unavailable or capped; observed counts are lower bounds, not evidence of absence.' },
    viewportCoverage: { ...viewport, partial: !complete },
    retrievals: pages.flatMap((page,i) => page?[{...tiles[i],fetchedAt:page.fetchedAt,sourceVersion:page.sourceVersion,...(page.retrievals?{retrievals:page.retrievals,sourceVersions:page.sourceVersions,versionStatus:page.versionStatus}:{})}]:[]),
    displayedAt: new Date().toISOString(),
    summary: summarizeEvidence(allFeatures, viewport.start, viewport.end, intent.compatibility?.renderer === 'signal' || /^(bigWig|wig)/.test(intent.type || '') ? 'signal' : 'interval',128,{sourceEnd:viewport.sourceEnd}),
  };
}

// Bins are explicitly summaries of observed records, never synthetic observations.
// Covered bases are a union; weighted means weight source rows by overlap length.
export function summarizeEvidence(features, start, end, family, count = 128,{sourceEnd=null}={}) {
  return drainProjectionWork(summarizeEvidenceWork(features,start,end,family,count,{sourceEnd}));
}
export function* summarizeEvidenceWork(features,start,end,family,count=128,{sourceEnd=null}={},options={}){
  const control=projectionWorkControl(options);control.check();
  const bins = Array.from({length: Math.min(count, Math.max(1,end-start))}, () => ({}));
  const starts=Array.from({length:bins.length},()=>[]);
  for (let i=0;i<bins.length;i++) {
    const checkpoint=control.step('projection-interval-aggregate');if(checkpoint){yield checkpoint;control.check();}
    const a=Math.floor(start+(end-start)*i/bins.length), b=Math.floor(start+(end-start)*(i+1)/bins.length);
    bins[i]={start:a,end:b,recordCount:0,boundaryCount:0,intervalCount:0,missingCount:0,minimum:null,maximum:null,weightedSum:0,weight:0};
  }
  let ordinal=0;
  for (const feature of features) {
    const checkpoint=control.step('projection-interval-aggregate');if(checkpoint){yield checkpoint;control.check();}
    const occurrence=ordinal++;
    if(isEvidenceBoundary(feature)){
      if(!evidenceOverlaps(feature,start,end,sourceEnd))continue;
      // Search actual integer bin boundaries, not a rounded proportional bin:
      // unequal-width bins still assign an internal-edge event to the right.
      let lo=0,hi=bins.length;
      while(lo<hi){const next=control.step('projection-interval-aggregate');if(next){yield next;control.check();}const mid=(lo+hi)>>1;if(bins[mid].end<=feature.start)lo=mid+1;else hi=mid;}
      const bin=bins[Math.min(lo,bins.length-1)];if(!bin)continue;
      bin.recordCount++;bin.boundaryCount++;
      const value=finiteSignal(feature.value);if(value===null)bin.missingCount++;
      else{bin.minimum=bin.minimum===null?value:Math.min(bin.minimum,value);bin.maximum=bin.maximum===null?value:Math.max(bin.maximum,value);}
      continue; // No interval, coverage length or mean weight is fabricated.
    }
    const first=Math.max(0,Math.floor((feature.start-start)/(end-start)*bins.length));
    const last=Math.min(bins.length-1,Math.floor((feature.end-1-start)/(end-start)*bins.length));
    let enqueued=false;
    for(let index=first;index<=last;index++) {
    const next=control.step('projection-interval-aggregate');if(next){yield next;control.check();}
    const bin=bins[index];
    const a=Math.max(feature.start,bin.start), b=Math.min(feature.end,bin.end);
    if(b<=a)continue;
    bin.recordCount++;bin.intervalCount++;
    // One occurrence wrapper, not one clipped tuple per overlapping bin. Keep
    // the original last index: accepted fractional ends use end-1 membership.
    if(!enqueued){starts[index].push({feature,ordinal:occurrence,lastIndex:last});enqueued=true;}
    const value=finiteSignal(feature.value);
    if(value===null)bin.missingCount++;
    else {bin.minimum=bin.minimum===null?value:Math.min(bin.minimum,value);bin.maximum=bin.maximum===null?value:Math.max(bin.maximum,value);bin.weightedSum+=value*(b-a);bin.weight+=b-a;}
    }
  }
  const active=[];
  const result=[];
  for(let index=0;index<bins.length;index++){
    const {weightedSum,weight,...bin}=bins[index];
    let retained=0;
    for(const item of active){const checkpoint=control.step('projection-interval-aggregate');if(checkpoint){yield checkpoint;control.check();}if(item.lastIndex>=index&&item.feature.end>bin.start)active[retained++]=item;}
    active.length=retained;
    for(const item of starts[index]){const checkpoint=control.step('projection-interval-aggregate');if(checkpoint){yield checkpoint;control.check();}active.push(item);}
    starts[index].length=0;
    // Original clipped tuples sorted ONLY by start. Input ordinal restores
    // stable ties after earlier bins sorted this reusable active array.
    active.sort((x,y)=>Math.max(x.feature.start,bin.start)-Math.max(y.feature.start,bin.start)||x.ordinal-y.ordinal);
    control.check();
    let coveredBases=0,right=-1;
    for(const {feature} of active){const checkpoint=control.step('projection-interval-aggregate');if(checkpoint){yield checkpoint;control.check();}const a=Math.max(feature.start,bin.start),b=Math.min(feature.end,bin.end);if(b<=a)continue;coveredBases+=Math.max(0,b-Math.max(a,right));right=Math.max(right,b);}
    result.push({...bin,coveredBases,unobservedBases:bin.end-bin.start-coveredBases,value:family==='signal'?(weight?weightedSum/weight:null):bin.recordCount});
  }
  yield control.flush('projection-interval-aggregate');control.check();
  return {family,method:family==='signal'?'overlap-weighted observed-row mean; zero-width events have no mean weight':'observed overlapping interval and boundary event count',boundaryPolicy:'Half-open viewport/bin membership; a known final source boundary is included only when sourceEnd equals the viewport end. Boundary events cover zero bases.',bins:result};
}
