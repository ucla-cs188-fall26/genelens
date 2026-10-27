import React,{useId,useState} from 'react';
const groups=[['needsAttention','Needs attention'],['saving','Saving'],['retainedDrafts','Retained drafts'],['conflicts','Conflicts'],['archived','Archived']];
const actions={'inspect-original':'Inspect original reference','resume-originals':'Review paused originals','review-delivery':'Review original delivery','review-conflict':'Review conflict','export-original':'Export original for review','open-preparation':'Open retained preparation','open-tool-input':'Open retained tool input','export-tool-input':'Export original tool input wrapper','read-saved-status':'Read saved status','inspect-original-copy':'Inspect original copy','export-archive':'Export archived original','inspect-storage-limit':'Inspect archive storage limit'};
const inputStatus={'user-edit':'User-prepared input','unclassified':'Saved input not classified','memory-only':'Input retained in memory only'};
export default function RecoveryGroupNavigation({overview,onAction,readAction}){
 const reasonId=useId(),[choice,setChoice]=useState(null),selected=choice?.owner===overview.owner?choice.group:'needsAttention',snapshot=overview.snapshot,group=snapshot.groups[selected];
 const current=()=>overview.isCurrent()===true;
 return <section className="recovery-center-groups" aria-label="Recovery center groups">
  <p>Live workspace {snapshot.identity?.workspaceId??'unavailable'} · account {snapshot.identity?.userId??'unavailable'}. Groups can overlap; their counts are not a combined total.</p>
  <nav aria-label="Recovery categories">{groups.map(([key,label])=><button type="button" key={key} aria-pressed={selected===key} onClick={()=>{if(current())setChoice({owner:overview.owner,group:key});}}>{label}: {snapshot.groups[key].count??'not fully inventoried'}</button>)}</nav>
  {selected==='retainedDrafts'&&<p>These are original-preparation drafts and declared local tool input records. Each tool row represents a field, not a scientific run. Unclassified inputs may be defaults, historical inputs or user drafts; this is not an inventory of every local form field.</p>}
  <h3>{groups.find(([key])=>key===selected)[1]}</h3>
  {!group.complete&&<p role="status">This group is not fully inventoried. Existing originals remain retained; absence has not been established.</p>}
  {group.complete&&group.items.length===0&&<p>No recorded items in this category for this account and workspace.</p>}
  {group.items.map((item,index)=>{const availability=readAction?.(item)??{enabled:!!onAction};return <article key={item.key}>
   <h4>{item.originalAction}</h4><p>Original identity: {item.originalId??'not recorded in this reference'}.</p><p>Actor: {item.actorId??'not recorded'} · workspace: {item.workspaceId}.</p>
   <p>{item.target.recorded?`Recorded requested offsets [${item.target.start}, ${item.target.end}).${item.target.valid===false?' This recorded interval is invalid.':''}`:'No genomic interval recorded; the original workspace scope is retained.'}</p>
   <p>Status: {item.kind==='tool-input'?(inputStatus[item.status]||item.status):item.status}. Last attempt: {item.lastAttempt===null?'not recorded':String(item.lastAttempt)}.</p>
   {item.kind==='tool-input'&&<p>{item.original.reason||'User-edited input retained on this device. This does not mean a scientific run was submitted or saved on the server.'}</p>}
   {item.kind==='saved-region-copy'&&<p>Original saved occurrence {item.occurrenceIndex+1}, source revision {item.sourceRevision}, sequence revision {item.sequenceRevisionId}.</p>}
   {item.status==='archived-locally'&&<p>Archived only on this device. This is not server cancellation.</p>}
   <button type="button" disabled={!onAction||!availability.enabled} aria-describedby={!availability.enabled?reasonId+'-'+index:undefined} onClick={()=>{if(!current()||overview.isItemCurrent?.(item)!==true)return;const next=readAction?.(item)??{enabled:!!onAction};if(next.enabled&&current()&&overview.isItemCurrent(item)===true)onAction?.(item,overview);}}>{actions[item.recommendedAction]||'Inspect original'}</button>
   {!availability.enabled&&<small id={reasonId+'-'+index}>{availability.reason||'This original action is unavailable in the current context.'}</small>}
   {item.kind==='tool-input'&&item.recommendedAction==='open-tool-input'&&<button type="button" disabled={!item.original.exportable} onClick={()=>{if(current()&&overview.isItemCurrent(item)===true)onAction?.(item,overview,'export-tool-input');}}>Export original tool input wrapper</button>}
   {item.kind==='tool-input'&&item.original.hasMemoryOnly&&<button type="button" onClick={()=>{if(current()&&overview.isItemCurrent(item)===true)onAction?.(item,overview,'export-memory-tool-input');}}>Export in-memory tool input</button>}
  </article>;})}
  {selected==='archived'&&<div><button type="button" disabled={overview.archives.startIndex===0||!Number.isSafeInteger(overview.archives.startIndex)} onClick={()=>overview.firstArchivePage()}>First archive page</button><button type="button" disabled={!Number.isSafeInteger(overview.archives.nextIndex)} onClick={()=>overview.nextArchivePage()}>Next archive page</button><small>Pages limit inspection only; stored originals are not removed or truncated.</small></div>}
 </section>;
}
