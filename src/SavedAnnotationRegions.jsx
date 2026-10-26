import React,{useId,useState} from 'react';
export default function SavedAnnotationRegions({regions,scope,onFrame,onCopy}){
 const [review,setReview]=useState(null),id=useId();
 const original=scope?.readOriginal?.();
 const read=(index,region)=>{
  try{return scope?.readAvailability?.(index,region)??null;}catch{return null;}
 };
 return <details>
  <summary>Saved annotation regions ({regions.length})</summary>
  <small>Retained DNA and annotations. Original source provenance was not recorded.</small>
  {original?.status==='retained'&&<div>
   <strong>Original copy request</strong>
   <p>Saved region {original.index+1} from source revision {original.revision}. Retained sequence revision: {original.sequenceRevisionId}. Recovery uses this original request, even if the saved region list has changed.</p>
   <button type="button" disabled={!original.canRecover||!onCopy} onClick={()=>{const current=scope?.readOriginal?.();if(current?.status==='retained'&&current.canRecover&&scope?.isOwnerCurrent?.()===true)onCopy?.({scope,recover:true});}}>Recover original copy request</button>
  </div>}
  {regions.map((region,index)=>{
   const availability=read(index,region),active=review?.region===region&&review.index===index;
   const reason=availability?.reason||(!availability?'Inspect this region again after the workspace finishes changing.':'');
   const invoke=kind=>{if(scope?.isCurrent(index,region)!==true)return;const fresh=read(index,region);if(!fresh||scope.isCurrent(index,region)!==true)return;if(kind==='frame'&&fresh.canFrame)onFrame?.(index,region);if(kind==='copy'&&fresh.canCopy)onCopy?.({index,region,scope});};
   return <div key={index} className="saved-annotation-region">
    <strong>{region.genome} · {region.chrom}:{region.start+1}</strong>
    <small>{region.annotations.map(item=>item.label).join(' · ')||'No active annotations'}</small>
    <button type="button" aria-expanded={active} onClick={()=>setReview(active?null:{index,region})}>Inspect retained region</button>
    {active&&<div>
     <p>{region.sequence.length.toLocaleString()} bases · {region.annotations.length.toLocaleString()} annotations. Creating a copy keeps this workspace unchanged.</p>
     <p id={id+'-'+index} role={reason?'status':undefined}>{reason||'Frame compatible working DNA or create a separate editable copy of the retained DNA.'}</p>
     <button type="button" disabled={!availability?.canFrame||!onFrame} aria-describedby={id+'-'+index} onClick={()=>invoke('frame')}>Frame matching working DNA</button>
     <button type="button" disabled={!availability?.canCopy||!onCopy} aria-describedby={id+'-'+index} onClick={()=>invoke('copy')}>Create editable copy</button>
    </div>}
   </div>;
  })}
 </details>;
}
