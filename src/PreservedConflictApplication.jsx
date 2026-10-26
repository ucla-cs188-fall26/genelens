import React,{useId} from 'react';
import {download} from './api.js';
import {usePreservedConflictReview} from './use-preserved-conflict-review.js';
const bounded=value=>value.length<=160?value:`${value.slice(0,160)}… (${value.length} bases; export complete comparison)`;
const known=value=>typeof value==='string'||typeof value==='number'?String(value):'Unavailable';

export default function PreservedConflictApplication(props){
 const {conflict,range,readOnly}=props,review=usePreservedConflictReview(props),reasonId=useId(),p=review.review?.preview,at=p?.target;
 const target=p?(at.boundary?p.beforeLength===0?'Empty working sequence; insertion boundary 0':at.start===0?'Before working base 1':at.start===p.beforeLength?`After working base ${p.beforeLength}`:`Between working bases ${at.start} and ${at.start+1}`:`Working bases ${at.start+1}–${at.end}`):null;
 return <article ref={review.rootRef} data-recovery-operation-id={conflict.id} tabIndex={-1}>
  <h3>{conflict.actorName||'Original actor unavailable'} · revision {known(conflict.parentRevision)}</h3><p>{conflict.reason}</p><pre>{JSON.stringify(conflict.payload,null,2)}</pre><p>Current selected project interval: [{range.start}, {range.end}). Applying uses this reviewed interval.</p>
  <button disabled={readOnly||!review.keepReady} onClick={review.keep}>Keep current DNA</button>
  <button aria-describedby={review.unavailable?reasonId:undefined} disabled={!!review.unavailable||review.review?.phase==='confirming'} onClick={event=>review.request(event?.currentTarget)}>Apply proposal to selected interval</button>
  {review.unavailable&&<p id={reasonId} role="status">{review.unavailable}</p>}
  {review.canReadStatus&&<button disabled={review.reading} onClick={review.readStatus}>{review.reading?'Reading saved conflict status':'Read saved conflict status'}</button>}
  {review.readMessage&&<p role="status">{review.readMessage}</p>}
  {p&&<section ref={review.comparisonRef} aria-label="Review preserved conflict application">
   <h4 ref={review.headingRef} tabIndex={-1}>Review conflict application</h4>
   <p>{target}{at.absolute?at.boundary?` · origin-adjusted working boundary ${at.absolute.start}`:` · origin-adjusted working bases ${at.absolute.start+1}–${at.absolute.end}`:''}.</p>
   <p>Remove {p.removed.length} bases; insert {p.inserted.length} bases. Length {p.beforeLength} → {p.afterLength}.</p>
   <p>Comparison uses forward working DNA. Workspace {known(p.source.workspaceId)} · {known(p.source.genome)} / {known(p.source.chrom)} · revision {known(p.source.revision)}. Original conflict {known(p.conflict.id)}.</p>
   <label>Before</label><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{p.context.left}[{bounded(p.removed)}]{p.context.right}</pre><label>After</label><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{p.context.left}[{bounded(p.inserted)}]{p.context.right}</pre>
   <small>Sequence-shape validation only. Biological function has not been evaluated.</small>
   <div><button onClick={()=>{const current=review.readPreview();if(current)download('biolens-conflict-comparison.json',JSON.stringify(current,null,2),'application/json');}}>Export complete comparison</button><button disabled={review.review.phase!=='review'} onClick={review.confirm}>Confirm reviewed application</button><button onClick={review.cancel}>Cancel review</button></div>
  </section>}
  {review.review?.phase==='confirming'?<p role="status">Review confirmation in progress. Closing does not cancel a request already sent.</p>:review.message&&<p role="status">{review.message}</p>}
 </article>;
}
