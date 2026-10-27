// Read-only composition. Sources and mutation/export authority stay with their
// existing owners. Group membership may overlap; there is deliberately no total.
const groupNames=['needsAttention','saving','retainedDrafts','conflicts','archived'];
const known=value=>value?.status==='known'||value?.status==='absent';
const knownList=(value,key)=>value?.status==='absent'||value?.status==='known'&&Array.isArray(value[key]);
const rows=(value,key)=>['known','partial'].includes(value?.status)&&Array.isArray(value[key])?value[key]:[];
const text=value=>typeof value==='string'&&value.length>0?value:null;
function target(value){
 const start=value?.start,end=value?.end;
 return Number.isSafeInteger(start)&&Number.isSafeInteger(end)?{recorded:true,start,end,valid:start>=0&&end>=start,genome:text(value.genome),chrom:text(value.chrom)}:{recorded:false};
}
export function recoveryCenterSnapshot({identity,journal,preparations,toolDrafts={status:'absent'},unknownPreparations,resolutionReferences,savedCopy,serverConflicts,archives,syncPaused=false}={}){
 const groups=Object.fromEntries(groupNames.map(name=>[name,{items:[],complete:false,count:null}])),issues=[];
 const validIdentity=text(identity?.userId)&&text(identity?.workspaceId);
 const sourceStates={journal:knownList(journal,'entries'),preparations:knownList(preparations,'records'),unknownPreparations:knownList(unknownPreparations,'references'),resolutionReferences:knownList(resolutionReferences,'originals'),savedCopy:known(savedCopy),serverConflicts:knownList(serverConflicts,'records'),archives:knownList(archives,'records')};
 if(!validIdentity)return {status:'unavailable',identity:null,groups,issues:['Verify the current account and workspace before reading recovery.'],attention:true};
 const belongs=request=>request?.userId===identity.userId&&request?.workspaceId===identity.workspaceId;
 const add=(item,names)=>{for(const name of names)groups[name].items.push(item);};
 const item=(key,kind,original,extra={})=>({key,kind,original,actorId:null,workspaceId:identity.workspaceId,originalAction:kind,originalId:null,target:{recorded:false},status:'unconfirmed',lastAttempt:null,recommendedAction:'inspect-original',...extra});
 for(const entry of rows(journal,'entries')){
  if(!belongs(entry?.request))continue;
  const request=entry.request,record=item('journal:'+entry.key,'journal',entry,{actorId:request.userId,originalAction:request.type,originalId:request.id,target:target(request.payload),status:entry.status,lastUpdate:Number.isFinite(entry.updatedAt)?entry.updatedAt:null,recommendedAction:entry.status==='queued'?(syncPaused?'resume-originals':'review-delivery'):entry.status==='conflict'?'review-conflict':'export-original'});
  if(entry.status==='queued')add(record,entry.error||syncPaused?['saving','needsAttention']:['saving']);
  else if(entry.status==='conflict')add(record,['needsAttention','conflicts']);
  else if(entry.status==='rejected')add(record,['needsAttention']);
  else{add(record,['needsAttention']);sourceStates.journal=false;issues.push('An original journal status is unsupported.');}
 }
 for(const preparation of rows(preparations,'records')){
  // The collector supplies original parsed records. Unknown schemas are retained
  // as attention, never interpreted as an empty draft or a never-issued request.
  const parsed=preparation.parsed;
  if(parsed?.status==='unknown'){sourceStates.preparations=false;add(item('preparation:'+preparation.kind,'unrecognized-preparation',preparation,{actorId:identity.userId,status:'unrecognized',recommendedAction:'export-original'}),['retainedDrafts','needsAttention']);continue;}
  if(parsed?.status!=='known')continue;
  const record=parsed.record;
  const owner=preparation.kind==='motif-match-batch'?record:record?.identity;
  if(owner?.workspaceId!==identity.workspaceId||owner?.userId!==identity.userId)continue;
  if(record.draft||Array.isArray(record.batches)&&record.batches.length)add(item('preparation:'+preparation.kind,'preparation',preparation,{actorId:identity.userId,originalAction:preparation.kind,originalId:record.draft?.draftId??null,target:target(record.draft?.baseline?.range),status:'retained-draft',recommendedAction:preparation.kind==='motif-match-batch'?'export-original':'open-preparation'}),['retainedDrafts']);
 }
 for(const reference of rows(unknownPreparations,'references')){
  if(!belongs(reference))continue;
  add(item('unknown:'+reference.kind+':'+reference.operationId,'unknown-preparation',reference,{actorId:reference.userId,originalAction:reference.type,originalId:reference.operationId,status:'outcome-unknown',recommendedAction:'inspect-original'}),['needsAttention']);
 }
 for(const reference of rows(resolutionReferences,'originals')){
  add(item('resolution:'+reference.conflictId,'conflict-resolution',reference,{actorId:identity.userId,originalAction:reference.resolution,originalId:reference.conflictId,target:target(reference),status:'outcome-unknown',recommendedAction:'read-saved-status'}),['needsAttention']);
 }
 if(sourceStates.savedCopy&&savedCopy.original){const original=savedCopy.original;add(item('saved-copy','saved-region-copy',original,{actorId:identity.userId,originalAction:'copy-retained-region',originalId:text(original.operationId),status:'outcome-unknown',sourceRevision:original.revision,occurrenceIndex:original.index,sequenceRevisionId:original.sequenceRevisionId,recommendedAction:'inspect-original-copy'}),['needsAttention']);}
 for(const conflict of rows(serverConflicts,'records')){
  if(conflict.status==='resolved')continue;
  const record=item('server-conflict:'+conflict.id,'server-conflict',conflict,{actorId:text(conflict.actor),originalAction:text(conflict.type)||'preserved-operation',originalId:text(conflict.id),target:target(conflict.payload),status:conflict.status,recommendedAction:'review-conflict'});add(record,['needsAttention','conflicts']);
  if(conflict.status!=='open'){sourceStates.serverConflicts=false;issues.push('A server conflict status is unsupported.');}
 }
 for(const archive of rows(archives,'records')){
  if(archive?.entry===null&&belongs(archive.owner)){
   const original=item('archive-unknown:'+archive.key,'unrecognized-archive',archive,{status:'unrecognized-archived-original',recommendedAction:archive.token?'export-archive':'inspect-storage-limit'});add(original,['archived','needsAttention']);sourceStates.archives=false;continue;
  }
  if(!belongs(archive?.entry?.request))continue;
  const entry=archive.entry,request=entry.request;add(item('archive:'+entry.key,'archived-original',archive,{actorId:request.userId,originalAction:request.type,originalId:request.id,target:target(request.payload),status:'archived-locally',archivedAt:archive.archivedAt,recommendedAction:'export-archive'}),['archived']);
 }
 sourceStates.toolDrafts=knownList(toolDrafts,'records');
 for(const original of rows(toolDrafts,'records')){
  if(!belongs(original))continue;
  const record=item('tool-input:'+original.panel+':'+original.tool+':'+original.field,'tool-input',original,{actorId:identity.userId,originalAction:original.label,originalId:original.panel+':'+original.tool+':'+original.field,status:original.status,recommendedAction:original.canOpen?'open-tool-input':'export-tool-input'});
  add(record,original.status==='user-edit'?['retainedDrafts']:['retainedDrafts','needsAttention']);
 }
 groups.saving.complete=sourceStates.journal;
 groups.retainedDrafts.complete=sourceStates.preparations&&sourceStates.toolDrafts;
 groups.conflicts.complete=sourceStates.journal&&sourceStates.serverConflicts;
 groups.archived.complete=sourceStates.archives;
 groups.needsAttention.complete=Object.values(sourceStates).every(Boolean);
 for(const group of Object.values(groups))group.count=group.complete?group.items.length:null;
 for(const [name,complete]of Object.entries(sourceStates))if(!complete)issues.push(name+' inventory is unavailable or partial; original absence is not established.');
 return {status:groups.needsAttention.complete?'ready':'partial',identity:{userId:identity.userId,workspaceId:identity.workspaceId},groups,issues,attention:groups.needsAttention.items.length>0||!groups.needsAttention.complete};
}

