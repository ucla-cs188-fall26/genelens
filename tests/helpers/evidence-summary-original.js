// Literal summarizeEvidence from evidence-viewport blob
// 425ca97edc40658757cf05b054bba621c075ded0, before bounded-space refactor.
import {finiteSignal} from '../../shared/evidence.js';
import {evidenceOverlaps,isEvidenceBoundary} from '../../shared/evidence-boundary.js';
export function originalSummary(features, start, end, family, count = 128,{sourceEnd=null}={}) {
  const bins = Array.from({length: Math.min(count, Math.max(1,end-start))}, () => ({}));
  for (let i=0;i<bins.length;i++) {
    const a=Math.floor(start+(end-start)*i/bins.length), b=Math.floor(start+(end-start)*(i+1)/bins.length);
    bins[i]={start:a,end:b,recordCount:0,boundaryCount:0,intervalCount:0,missingCount:0,minimum:null,maximum:null,weightedSum:0,weight:0,intervals:[]};
  }
  for (const feature of features) {
    if(isEvidenceBoundary(feature)){
      if(!evidenceOverlaps(feature,start,end,sourceEnd))continue;
      // Search actual integer bin boundaries, not a rounded proportional bin:
      // unequal-width bins still assign an internal-edge event to the right.
      let lo=0,hi=bins.length;
      while(lo<hi){const mid=(lo+hi)>>1;if(bins[mid].end<=feature.start)lo=mid+1;else hi=mid;}
      const bin=bins[Math.min(lo,bins.length-1)];if(!bin)continue;
      bin.recordCount++;bin.boundaryCount++;
      const value=finiteSignal(feature.value);if(value===null)bin.missingCount++;
      else{bin.minimum=bin.minimum===null?value:Math.min(bin.minimum,value);bin.maximum=bin.maximum===null?value:Math.max(bin.maximum,value);}
      continue; // No interval, coverage length or mean weight is fabricated.
    }
    const first=Math.max(0,Math.floor((feature.start-start)/(end-start)*bins.length));
    const last=Math.min(bins.length-1,Math.floor((feature.end-1-start)/(end-start)*bins.length));
    for(let index=first;index<=last;index++) {
    const bin=bins[index];
    const a=Math.max(feature.start,bin.start), b=Math.min(feature.end,bin.end);
    if(b<=a)continue;
    bin.recordCount++;bin.intervalCount++; bin.intervals.push([a,b]);
    const value=finiteSignal(feature.value);
    if(value===null)bin.missingCount++;
    else {bin.minimum=bin.minimum===null?value:Math.min(bin.minimum,value);bin.maximum=bin.maximum===null?value:Math.max(bin.maximum,value);bin.weightedSum+=value*(b-a);bin.weight+=b-a;}
    }
  }
  return {family,method:family==='signal'?'overlap-weighted observed-row mean; zero-width events have no mean weight':'observed overlapping interval and boundary event count',boundaryPolicy:'Half-open viewport/bin membership; a known final source boundary is included only when sourceEnd equals the viewport end. Boundary events cover zero bases.',bins:bins.map(({intervals,weightedSum,weight,...bin})=>{
    let coveredBases=0,right=-1;
    for(const [a,b] of intervals.sort((x,y)=>x[0]-y[0])){coveredBases+=Math.max(0,b-Math.max(a,right));right=Math.max(right,b);}
    return {...bin,coveredBases,unobservedBases:bin.end-bin.start-coveredBases,value:family==='signal'?(weight?weightedSum/weight:null):bin.recordCount};
  })};
}
