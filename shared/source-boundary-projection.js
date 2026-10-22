/** Source boundaries attach to a retained inward base, never a new adjacency. */
export function projectSourceBoundary(revision,boundary,affinity){
 const reference=revision?.reference,segments=revision?.segments;
 if(!Number.isSafeInteger(boundary)||!Number.isSafeInteger(reference?.start)||!Number.isSafeInteger(reference?.length)||reference.length<=0||!Array.isArray(segments))return null;
 const first=reference.start,last=first+reference.length;
 if(boundary<first||boundary>last||!Number.isSafeInteger(last))return null;
 if(affinity!==undefined&&!['left','right'].includes(affinity))return null;
 const side=affinity||(boundary===first?'right':'left'),attached=side==='right'?boundary:boundary-1;
 if(attached<first||attached>=last)return null;
 let position=0;const matches=[];
 for(const segment of segments){
  if(!segment||!Number.isSafeInteger(segment.length)||segment.length<=0||!['+',undefined].includes(segment.orientation)||segment.referenceStart!==null&&(!Number.isSafeInteger(segment.referenceStart)||segment.referenceStart<0))return null;
  if(segment.referenceStart!==null&&segment.referenceStart<=attached&&attached<segment.referenceStart+segment.length){
   const mapped=position+attached-segment.referenceStart+(side==='left'?1:0);
   matches.push({start:mapped,end:mapped,referenceStart:boundary,referenceEnd:boundary,segmentId:segment.id});
  }
  position+=segment.length;
 }
 return matches.length===1?matches[0]:null;
}
