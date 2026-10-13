import React,{useMemo,useState} from 'react';

/** Detailed evidence is presentation only. Its current immutable hit stays the
 * source of truth; a closed disclosure creates neither JSON nor a hidden pre. */
function MotifPredictionEvidence({hit}) {
  const [open,setOpen]=useState(false);
  const text=useMemo(()=>open?JSON.stringify(hit,null,2):null,[open,hit]);
  return <details onToggle={event=>setOpen(event.currentTarget.open)}><summary>Original prediction scores and provenance</summary>{open&&<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{text}</pre>}</details>;
}
export default React.memo(MotifPredictionEvidence);
