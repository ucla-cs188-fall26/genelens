import React,{useMemo} from 'react';
import {useAutomaticDetail} from './automatic-result-presentation-context.js';

/** Detailed evidence is presentation only. Its current immutable hit stays the
 * source of truth; a closed disclosure creates neither JSON nor a hidden pre. */
function MotifPredictionEvidence({hit}) {
  const detail=useAutomaticDetail('motif-evidence:'+hit.id),open=detail.open;
  const text=useMemo(()=>open?JSON.stringify(hit,null,2):null,[open,hit]);
  return <details {...detail}><summary>Original prediction scores and provenance</summary>{open&&<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{text}</pre>}</details>;
}
export default React.memo(MotifPredictionEvidence);
