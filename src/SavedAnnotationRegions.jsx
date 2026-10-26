import React,{useId,useState} from 'react';
export default function SavedAnnotationRegions({regions,scope,onFrame,onCopy}){
 const [review,setReview]=useState(null),id=useId();
 const read=(index,region)=>{
  try{if(scope?.isCurrent(index,region)!==true)return null;const availability=scope.readAvailability(index,region);return scope.isCurrent(index,region)===true?availability:null;}catch{return null;}
 };
 return <details>
  <summary>Saved annotation regions ({regions.length})</summary>
  <small>Retained DNA and annotations. Original source provenance was not recorded.</small>
  {regions.map((region,index)=>{
   const availability=read(index,region),active=review?.region===region&&review.index===index;
   const reason=availability?.reason||(!availability?'Inspect this region again after the workspace finishes changing.':'');
   const invoke=kind=>{const fresh=read(index,region);if(!fresh)return;if(kind==='frame'&&fresh.canFrame)onFrame?.(index,region);if(kind==='copy'&&fresh.canCopy)onCopy?.({index,region,scope});if(kind==='recover'&&fresh.canRecover)onCopy?.({index,region,scope,recover:true});};
   return <div key={index} className="saved-annotation-region">
    <strong>{region.genome} · {region.chrom}:{region.start+1}</strong>
    <small>{region.annotations.map(item=>item.label).join(' · ')||'No active annotations'}</small>
    <button type="button" aria-expanded={active} onClick={()=>setReview(active?null:{index,region})}>Inspect retained region</button>
    {active&&<div>
     <p>{region.sequence.length.toLocaleString()} bases · {region.annotations.length.toLocaleString()} annotations. Creating a copy keeps this workspace unchanged.</p>
     <p id={id+'-'+index} role={reason?'status':undefined}>{reason||'Frame compatible working DNA or create a separate editable copy of the retained DNA.'}</p>
     <button type="button" disabled={!availability?.canFrame||!onFrame} aria-describedby={id+'-'+index} onClick={()=>invoke('frame')}>Frame matching working DNA</button>
     <button type="button" disabled={!availability?.canCopy||!onCopy} aria-describedby={id+'-'+index} onClick={()=>invoke('copy')}>Create editable copy</button>
     {availability?.canRecover&&<button type="button" aria-describedby={id+'-'+index} onClick={()=>invoke('recover')}>Recover original copy request</button>}
    </div>}
   </div>;
  })}
 </details>;
}
