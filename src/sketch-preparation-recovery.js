import {makeSketchPreparation,readSketchPreparation,makeSketchSubmission,sketchAcknowledgementMatches,sketchJournalMatches,sameSketchBaseline} from '../shared/sketch-preparation-draft.js';
import {createOperationIssueTicket,isNeverIssuedFailure} from '../shared/never-issued-operation.js';

/** Adapter over the existing workspace-field owner. Never sends or retries. */
export function createSketchPreparationRecovery({identity,kind,read,update,readStorageStatus,isCurrent=()=>true}){
 if(typeof read!=='function'||typeof update!=='function'||typeof readStorageStatus!=='function'||typeof isCurrent!=='function')throw Error('Sketch recovery requires canonical field and status readers.');
 // Reject unverified/unscoped identities at construction, without storing data.
 makeSketchPreparation(identity,kind);
 const retentionGrants=new WeakMap();
 const allowed=capability=>isCurrent()&&capability?.isLive===true&&capability?.readOnly===false;
 const parsed=()=>readSketchPreparation(read(),identity,kind);
 const blocked=message=>({status:'blocked',canIssue:false,message});
 function edit(change,capability){
  if(!allowed(capability))return blocked('Return to the live editable workspace to change this preparation.');
  const before=parsed();if(before.status==='unknown')return blocked('The retained preparation needs explicit review; it was not overwritten.');
  try{const record=before.record||makeSketchPreparation(identity,kind),next=change(record);if(!next||sameSketchBaseline(next,record))return {status:'unchanged',canIssue:false};}catch(error){return blocked(error.message);}
  let result=blocked('The retained preparation needs explicit review; it was not overwritten.');
  update(value=>{
   if(!allowed(capability))return value;
   const found=readSketchPreparation(value,identity,kind);if(found.status==='unknown')return value;
   const current=found.record||makeSketchPreparation(identity,kind);
   try{const next=change(current);if(!next)return value;result={status:'updated',canIssue:false};return next;}catch(error){result=blocked(error.message);return value;}
  });
  return result;
 }
 function observe(change){
  const before=parsed();if(before.status!=='known'||!change(before.record))return false;
  let changed=false;
  update(value=>{
   const found=readSketchPreparation(value,identity,kind);if(found.status!=='known')return value;
   const next=change(found.record);if(!next)return value;
   changed=true;return makeSketchPreparation(identity,kind,next.draft,next.submissions);
  });
  return changed;
 }
 function setDraft(draft,capability){return edit(record=>{
  if(record.draft&&draft?.draftId===record.draft.draftId&&draft.generation<=record.draft.generation&&!sameSketchBaseline(draft,record.draft))throw Error('A changed preparation requires a newer input generation.');
  return makeSketchPreparation(identity,kind,draft,record.submissions);
 },capability);}
 const capturedMatches=(record,captured)=>record.draft?.variant==='stroke'&&record.draft.draftId===captured.draftId&&record.draft.generation===captured.generation&&sameSketchBaseline(record.draft.anchor,captured.anchor)&&record.draft.color===captured.color&&!record.submissions.some(item=>item.draftId===captured.draftId&&item.generation===captured.generation);
 return Object.freeze({
  read:parsed,
  setDraft,
  seedCapturedDraft(draft,capability){
   if(kind!=='viewport-note'||draft?.variant!=='stroke'||!allowed(capability))return blocked('A current viewport stroke is required.');
   const before=parsed(),previous=before.record?.draft,previousIssued=previous&&before.record.submissions.some(item=>item.draftId===previous.draftId&&item.generation===previous.generation);
   if(before.status==='unknown'||previous&&!previousIssued)return blocked('Review or discard the existing local preparation before drawing another stroke.');
   if(previous&&draft.draftId===previous.draftId&&draft.generation<=previous.generation)return blocked('A new stroke requires a new logical preparation.');
   const result=setDraft(draft,capability),after=parsed();
   if(!allowed(capability)||after.status!=='known'||!sameSketchBaseline(after.record.draft,draft))return result.status==='blocked'?result:blocked('The stroke preparation changed before its gesture began.');
   const grant=Object.freeze({});retentionGrants.set(grant,{draftId:draft.draftId,generation:draft.generation,anchor:structuredClone(draft.anchor),color:draft.color});
   return {status:'seeded',canIssue:false,grant};
  },
  retainCapturedDraft(grant,points){
   const captured=retentionGrants.get(grant);if(!captured)return blocked('This stroke retention grant is unavailable.');retentionGrants.delete(grant);
   let result=blocked('A newer preparation or submitted request owns this field.');
   const eligible=record=>capturedMatches(record,captured);
   const before=parsed();if(before.status!=='known'||!eligible(before.record))return result;
   try{makeSketchPreparation(identity,kind,{...before.record.draft,points},before.record.submissions);}catch(error){return blocked(error.message);}
   update(value=>{const found=readSketchPreparation(value,identity,kind);if(found.status!=='known'||!eligible(found.record))return value;try{const next=makeSketchPreparation(identity,kind,{...found.record.draft,points},found.record.submissions);result={status:'retained',canIssue:false};return next;}catch(error){result=blocked(error.message);return value;}});
   return result;
  },
  discardCapturedDraft(grant){
   const captured=retentionGrants.get(grant);if(!captured)return blocked('This stroke cleanup grant is unavailable.');retentionGrants.delete(grant);
   const before=parsed();if(before.status!=='known'||!capturedMatches(before.record,captured))return blocked('A newer preparation or submitted request owns this field.');
   let discarded=false;update(value=>{const found=readSketchPreparation(value,identity,kind);if(found.status!=='known'||!capturedMatches(found.record,captured))return value;discarded=true;return makeSketchPreparation(identity,kind,null,found.record.submissions);});
   return discarded?{status:'discarded',canIssue:false}:blocked('A newer preparation or submitted request owns this field.');
  },
  rebindDraft(baseline,capability){return edit(record=>record.draft&&kind!=='viewport-note'?makeSketchPreparation(identity,kind,{...record.draft,generation:record.draft.generation+1,baseline},record.submissions):null,capability);},
  discardDraft(capability){return edit(record=>makeSketchPreparation(identity,kind,null,record.submissions),capability);},
  discardUnknown(expectedRaw,capability){
   if(!allowed(capability))return blocked('Return to the live editable workspace before discarding unrecognized local preparation.');
   const before=parsed();if(before.status!=='unknown')return blocked('The unrecognized local preparation has changed.');
   const matches=value=>{try{return Object.is(value,expectedRaw)||sameSketchBaseline(value,expectedRaw);}catch{return false;}};
   if(!matches(before.raw))return blocked('The unrecognized local preparation has changed.');
   let discarded=false;update(value=>{if(!allowed(capability)||readSketchPreparation(value,identity,kind).status!=='unknown'||!matches(value))return value;discarded=true;return null;});
   return discarded?{status:'discarded',canIssue:false,message:'Unrecognized local preparation removed. Issued requests were not cancelled or removed and may still complete.'}:blocked('The unrecognized local preparation has changed.');
  },
  claimSubmission(metadata,capability){
   if(!allowed(capability))return blocked('Return to the live editable workspace before saving this preparation.');
   let submission;try{submission=makeSketchSubmission(identity,kind,metadata);}catch(error){return blocked(error.message);}
   const initial=parsed();
   if(initial.status!=='known'||!initial.record.draft||initial.record.draft.draftId!==submission.draftId||initial.record.draft.generation!==submission.generation)return blocked('The current preparation is unavailable or has changed.');
   if(kind==='viewport-note'&&initial.record.draft.variant==='stroke'&&initial.record.draft.points.length<2)return blocked('A partial stroke needs at least two original points before saving.');
   if(initial.record.submissions.some(item=>item.operationId===submission.operationId||item.draftId===submission.draftId&&item.generation===submission.generation))return {status:'already-submitted',canIssue:false,message:'This preparation already has an issued or unconfirmed request. Use its existing recovery controls.'};
   let result=blocked('The current preparation is unavailable or has changed.'),added=false;
   update(value=>{
    if(!allowed(capability))return value;
    const found=readSketchPreparation(value,identity,kind);if(found.status!=='known')return value;
    const record=found.record;
    if(!record.draft||record.draft.draftId!==submission.draftId||record.draft.generation!==submission.generation)return value;
    if(record.submissions.some(item=>item.operationId===submission.operationId||item.draftId===submission.draftId&&item.generation===submission.generation)){result={status:'already-submitted',canIssue:false,message:'This preparation already has an issued or unconfirmed request. Use its existing recovery controls.'};return value;}
    try{const next=makeSketchPreparation(identity,kind,record.draft,[...record.submissions,submission]);added=true;result={status:'claimed',canIssue:true,submission};return next;}
    catch(error){result={status:'capacity',canIssue:false,message:error.message};return value;}
   });
   if(!added)return result;
   let storage;try{storage=readStorageStatus();}catch(error){storage={state:'memory-only',message:error.message};}
   const after=parsed(),stillCurrent=allowed(capability)&&after.status==='known'&&after.record.draft?.draftId===submission.draftId&&after.record.draft?.generation===submission.generation;
   if(!stillCurrent||!storage||!['saved','memory-pressure'].includes(storage.state)){
    // No send function exists here: only this synchronous pre-issue path can
    // prove the new claim was never issued. Preserve every newer field/claim.
    observe(record=>({draft:record.draft,submissions:record.submissions.filter(item=>!sameSketchBaseline(item,submission))}));
    return stillCurrent?{status:'storage-unavailable',canIssue:false,message:storage?.message||'Local persistence is unavailable; preparation remains in memory and no request was issued.'}:blocked('The preparation owner or input changed before issue; no request was issued.');
   }
   return {...result,issueTicket:createOperationIssueTicket({operationId:submission.operationId,userId:submission.userId,workspaceId:submission.workspaceId,type:submission.type})};
  },
  observeAck(proof){
   return observe(record=>{
    const acknowledged=record.submissions.filter(item=>sketchAcknowledgementMatches(item,kind,proof));if(!acknowledged.length)return null;
    const clears=record.draft&&acknowledged.some(item=>item.draftId===record.draft.draftId&&item.generation===record.draft.generation);
    return {draft:clears?null:record.draft,submissions:record.submissions.filter(item=>!acknowledged.includes(item))};
   });
  },
  observeFailure(operationId,error){
   return observe(record=>{
    if(!record.submissions.some(item=>item.operationId===operationId))return null;
    const neverIssued=record.submissions.find(item=>item.operationId===operationId&&isNeverIssuedFailure(error,{operationId:item.operationId,userId:item.userId,workspaceId:item.workspaceId,type:item.type}));
    if(neverIssued)return {draft:record.draft,submissions:record.submissions.filter(item=>item!==neverIssued)};
    return {draft:record.draft,submissions:record.submissions.map(item=>item.operationId===operationId?{...item,status:'unconfirmed',error:String(error?.message??error??'Save not confirmed.').slice(0,1024)}:item)};
   });
  },
  reconcile({workspaceId,events=[],journalEntries=[]}={}){
   if(workspaceId!==identity.workspaceId||!Array.isArray(events)||!Array.isArray(journalEntries))return false;
   const before=parsed();if(before.status!=='known'||!before.record.submissions.length)return false;
   const needed=new Set(before.record.submissions.map(item=>item.operationId)),eventIndex=new Map(),journalIndex=new Map();
   for(const event of events){const id=event?.id;if(needed.has(id)){if(!eventIndex.has(id))eventIndex.set(id,[]);eventIndex.get(id).push(event);}}
   for(const entry of journalEntries){const id=entry?.request?.id;if(needed.has(id)){if(!journalIndex.has(id))journalIndex.set(id,[]);journalIndex.get(id).push(entry);}}
   return observe(record=>{
    const acknowledged=record.submissions.filter(item=>(eventIndex.get(item.operationId)||[]).filter(event=>sketchAcknowledgementMatches(item,kind,{workspaceId,event})).length===1);
    const submissions=record.submissions.filter(item=>!acknowledged.includes(item)).map(item=>{
     const matching=(journalIndex.get(item.operationId)||[]).filter(entry=>sketchJournalMatches(item,kind,entry));
     return matching.length===1?{...item,status:matching[0].status,...(matching[0].error?{error:String(matching[0].error).slice(0,1024)}:{})}:{...item,status:'unconfirmed'};
    });
    const clears=record.draft&&acknowledged.some(item=>item.draftId===record.draft.draftId&&item.generation===record.draft.generation);
    const next={draft:clears?null:record.draft,submissions};
    return JSON.stringify(next.draft)===JSON.stringify(record.draft)&&JSON.stringify(next.submissions)===JSON.stringify(record.submissions)?null:next;
   });
  },
 });
}
