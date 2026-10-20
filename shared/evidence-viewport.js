import { finiteSignal } from './evidence.js';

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
  const allFeatures = [...features.values()].filter(feature=>feature.end>viewport.start&&feature.start<viewport.end).sort((a,b) => a.start-b.start || a.end-b.end);
  const first = pages.find(Boolean) || {};
  return { ...first, ...intent, features: allFeatures,
    truncated:!complete,error:complete?null:first.error||null,sourceVersion:versions.size===1&&!unverified&&!conflicting?[...versions][0]:'not supplied',sourceVersions:[...versions],versionStatus:conflicting?'conflicting':unverified?'unverified':'consistent',
    status: complete ? (allFeatures.length ? 'complete' : 'empty') : relevant.some(tile => tile.status === 'retrying') ? 'retrying' : pages.some(page => page?.features?.length) ? 'partial' : relevant.some(tile => tile.status === 'loading') ? 'loading' : relevant.every(tile=>['unsupported','unavailable'].includes(tile.status))?'unavailable':'failed',
    completeness: { complete, tiles: coverage, returned: allFeatures.length, countsAreLowerBounds: !complete&&!conflicting, limitation: complete ? null : conflicting?'Source versions differ between tiles; this is not a coherent snapshot. Retry to refresh.':'Some viewport tiles remain unavailable or capped; observed counts are lower bounds, not evidence of absence.' },
    viewportCoverage: { ...viewport, partial: !complete },
    retrievals: pages.flatMap((page,i) => page?[{...tiles[i],fetchedAt:page.fetchedAt,sourceVersion:page.sourceVersion,...(page.retrievals?{retrievals:page.retrievals,sourceVersions:page.sourceVersions,versionStatus:page.versionStatus}:{})}]:[]),
    displayedAt: new Date().toISOString(),
    summary: summarizeEvidence(allFeatures, viewport.start, viewport.end, intent.compatibility?.renderer === 'signal' || /^(bigWig|wig)/.test(intent.type || '') ? 'signal' : 'interval'),
  };
}

// Bins are explicitly summaries of observed records, never synthetic observations.
// Covered bases are a union; weighted means weight source rows by overlap length.
export function summarizeEvidence(features, start, end, family, count = 128) {
  const bins = Array.from({length: Math.min(count, Math.max(1,end-start))}, () => ({}));
  for (let i=0;i<bins.length;i++) {
    const a=Math.floor(start+(end-start)*i/bins.length), b=Math.floor(start+(end-start)*(i+1)/bins.length);
    bins[i]={start:a,end:b,recordCount:0,missingCount:0,minimum:null,maximum:null,weightedSum:0,weight:0,intervals:[]};
  }
  for (const feature of features) {
    const first=Math.max(0,Math.floor((feature.start-start)/(end-start)*bins.length));
    const last=Math.min(bins.length-1,Math.floor((feature.end-1-start)/(end-start)*bins.length));
    for(let index=first;index<=last;index++) {
    const bin=bins[index];
    const a=Math.max(feature.start,bin.start), b=Math.min(feature.end,bin.end);
    if(b<=a)continue;
    bin.recordCount++; bin.intervals.push([a,b]);
    const value=finiteSignal(feature.value);
    if(value===null)bin.missingCount++;
    else {bin.minimum=bin.minimum===null?value:Math.min(bin.minimum,value);bin.maximum=bin.maximum===null?value:Math.max(bin.maximum,value);bin.weightedSum+=value*(b-a);bin.weight+=b-a;}
    }
  }
  return {family,method:family==='signal'?'overlap-weighted observed-row mean; overlapping rows each contribute':'observed overlapping record count',bins:bins.map(({intervals,weightedSum,weight,...bin})=>{
    let coveredBases=0,right=-1;
    for(const [a,b] of intervals.sort((x,y)=>x[0]-y[0])){coveredBases+=Math.max(0,b-Math.max(a,right));right=Math.max(right,b);}
    return {...bin,coveredBases,unobservedBases:bin.end-bin.start-coveredBases,value:family==='signal'?(weight?weightedSum/weight:null):bin.recordCount};
  })};
}
