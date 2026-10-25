import React from 'react';
import {download} from './api.js';
const short=sequence=>sequence.length<=160?sequence:`${sequence.slice(0,160)}… (${sequence.length} bases; export the complete comparison)`;
const value=item=>typeof item==='string'||typeof item==='number'?String(item):'Unavailable';

export default function AdvancedEditComparison({review,onConfirm,onCancel,readPreview,message,comparisonRef,headingRef}){
 const p=review.preview,at=p.target,absolute=at.absolute,boundaryLabel=p.beforeLength===0?'Empty working sequence; insertion boundary 0':at.start===0?'Before working base 1':at.start===p.beforeLength?`After working base ${p.beforeLength}`:`Boundary between working bases ${at.start} and ${at.start+1}`,kind=!p.inserted.length&&p.removed.length?'deletion':at.boundary?'insertion':'replacement';
 return <section ref={comparisonRef} aria-label="Review advanced DNA edit">
  <h3 ref={headingRef} tabIndex={-1}>Review {kind}</h3>
  <p>{at.boundary?boundaryLabel:`Working bases ${at.start+1}–${at.end}`}{absolute?at.boundary?` · origin-adjusted working boundary ${absolute.start}`:` · origin-adjusted working bases ${absolute.start+1}–${absolute.end}`:''}.</p>
  <p>Remove {p.removed.length} bases; insert {p.inserted.length} bases. Length {p.beforeLength} → {p.afterLength}.</p>
  {!p.inserted.length&&p.removed.length>0&&<p>The empty replacement deletes this interval.</p>}
  <p>Comparison uses forward working DNA. Current display strand: {p.displayStrand||'unavailable'}.</p>
  <label>Before</label><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{p.context.left}[{short(p.removed)}]{p.context.right}</pre><label>After</label><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{p.context.left}[{short(p.inserted)}]{p.context.right}</pre>
  <p>Workspace {value(p.source.workspaceId)} · {value(p.source.genome)} / {value(p.source.chrom)} · original revision {value(p.source.revision)}.</p>
  <small>Sequence-shape validation only. Biological function has not been evaluated.</small>
  <div><button type="button" onClick={()=>{const current=readPreview();if(current)download('biolens-advanced-edit-comparison.json',JSON.stringify(current,null,2),'application/json');}}>Export complete comparison</button><button type="button" disabled={review.phase!=='review'} onClick={onConfirm}>Confirm {kind}</button><button type="button" onClick={onCancel}>Cancel review</button></div>
  {(review.phase==='confirming'||message)&&<p role="status">{review.phase==='confirming'?'Checking current edit review. See edit status for any issued operation.':message}</p>}
 </section>;
}
