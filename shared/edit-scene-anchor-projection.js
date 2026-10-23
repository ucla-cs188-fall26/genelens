import {sequenceRevision} from './coordinate-model.js';

const integer=value=>Number.isSafeInteger(value)&&value>=0;
const text=value=>typeof value==='string'&&value.length>0;
function validSegments(segments,length){
 if(!Array.isArray(segments)||segments.length>100000)return false;
 const ranges=new Map();let total=0;
 for(let index=0;index<segments.length;index++){
  const s=segments[index];
  if(!s||!text(s.id)||!integer(s.offset)||!integer(s.length)||!s.length||!integer(s.offset+s.length)||s.orientation!==undefined&&s.orientation!=='+')return false;
  const list=ranges.get(s.id)||[];list.push([s.offset,s.offset+s.length]);ranges.set(s.id,list);total+=s.length;
 }
 if(total!==length)return false;
 for(const list of ranges.values()){
  list.sort((a,b)=>a[0]-b[0]);
  for(let i=1;i<list.length;i++)if(list[i][0]<list[i-1][1])return false;
 }
 return true;
}

/** Validated stable identities are disjoint within each ID. Index captured
 * offsets once; traverse current segments in their actual scene order. This
 * avoids captured-by-current crossproducts even when no intervals intersect.
 * Adjacent scene ranges merge before applying the128 visible-piece budget. */
function indexedPieces(captured,current){
 const byId=new Map();
 for(const segment of captured){
  const offset=segment.offset,list=byId.get(segment.id)||[];
  list.push({start:offset,end:offset+segment.length});byId.set(segment.id,list);
 }
 for(const list of byId.values())list.sort((a,b)=>a.start-b.start);
 const pieces=[];let position=0;
 for(const segment of current){
  const origin=position,offset=segment.offset,end=offset+segment.length;
  position+=segment.length;
  const list=byId.get(segment.id);if(!list)continue;
  let low=0,high=list.length;
  while(low<high){const middle=Math.floor((low+high)/2);if(list[middle].end<=offset)low=middle+1;else high=middle;}
  for(let index=low;index<list.length&&list[index].start<end;index++){
   const left=Math.max(offset,list[index].start),right=Math.min(end,list[index].end);
   if(right<=left)continue;
   const start=origin+left-offset,finish=origin+right-offset,last=pieces.at(-1);
   if(last?.end===start)last.end=finish;
   else{pieces.push({start,end:finish});if(pieces.length>128)return null;}
  }
 }
 return pieces;
}

/** Captured BEFORE identities -> current acknowledged working geometry only.
 * Never infer a reference interval, borrow the opposite neighbor, or fill gaps.
 * Local-only/missing targets need a separate intended-context inset. */
export function projectEditSceneAnchors(descriptor,state,projection){
 try{
  const evidence=descriptor.mapping?.provenance?.beforeAnchors,boundary=evidence?.boundary;
  if(evidence?.status!=='available'||evidence.schema!=='biolens-edit-before-anchors/1'||evidence.revision!==descriptor.baseline.sequenceRevision||!boundary||boundary.kind!=='boundary'||boundary.revision!==evidence.revision||boundary.start!==descriptor.target.start||boundary.end!==boundary.start||boundary.boundary!==boundary.start||!['left','right'].includes(boundary.affinity))return null;
  const sameSource=anchor=>anchor?.domain==='project'&&anchor.assembly===state.genome&&anchor.contig===state.chrom&&anchor.strand===descriptor.display.strand&&anchor.revision===evidence.revision;
  if(!sameSource(boundary)||typeof state.sequence!=='string'||state.sequence.length>100000||!integer(state.start)||!integer(state.start+state.sequence.length))return null;
  const revision=sequenceRevision(state);
  if(!validSegments(revision.segments,state.sequence.length))return null;
  const neighbor=boundary.affinity==='right'?boundary.rightNeighbor:boundary.leftNeighbor;
  if(!text(neighbor?.segmentId)||!integer(neighbor.offset))return null;
  let position=0,sceneBoundary=null;
  for(const s of revision.segments){
   if(s.id===neighbor.segmentId&&neighbor.offset>=s.offset&&neighbor.offset<s.offset+s.length)
    sceneBoundary=position+neighbor.offset-s.offset+(boundary.affinity==='left'?1:0);
   position+=s.length;
  }
  const removed=evidence.removedTarget,count=descriptor.removed.length;
  let pieces=[];
  if(count){
   if(!sameSource(removed)||removed.kind!=='interval'||removed.start!==descriptor.target.start||removed.end!==descriptor.target.end||!validSegments(removed.segments,count))return null;
   pieces=indexedPieces(removed.segments,revision.segments);
   if(!pieces||pieces.reduce((n,p)=>n+p.end-p.start,0)!==count)return null;
  }else if(removed!==null)return null;
  // Intervals can survive even when an adjacent base is gone. Only insertion
  // placement depends on its chosen neighbor; never substitute the other side.
  if(sceneBoundary===null){
   if(projection.counts.inserted&&projection.kind!=='substitution')return null;
   if(!pieces.length)return null;
   sceneBoundary=pieces[0].start;
  }
  const absolute=offset=>state.start+offset;
  const intervals=pieces.map(p=>({start:absolute(p.start),end:absolute(p.end)}));
  const at=absolute(sceneBoundary),marks=[];
  if(projection.kind==='substitution')for(const interval of intervals)marks.push({kind:'substitution',interval,count:interval.end-interval.start});
  else{
   for(const interval of intervals)marks.push({kind:'deletion',boundary:interval.start,beforeInterval:interval,count:interval.end-interval.start});
   if(projection.counts.inserted)marks.push({kind:'insertion',boundary:at,interval:{start:at,end:at},count:projection.counts.inserted});
  }
  // A boundary neighbor is relevant to insertion placement only. Never pull
  // interval summaries into unrelated bases inserted beside that neighbor.
  // Disjoint coverage has an explicit representative point, not a fake span.
  const representativePosition=intervals[0]?.start??at;
  const summaryInterval=intervals.length===1?intervals[0]:{start:representativePosition,end:representativePosition};
  return {...projection,coordinateDomain:'acknowledged-working',mappedPieceCount:pieces.length,intendedInterval:projection.afterInterval,
   mappedIntervals:intervals,representativePosition,beforeInterval:summaryInterval,afterInterval:summaryInterval,marks};
 }catch{return null;}
}
