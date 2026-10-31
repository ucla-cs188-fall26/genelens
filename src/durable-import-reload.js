// A durable identity receipt is NOT a workspace body/source certificate.
// A real document reload releases the old runtime before the original boot GET.
export function reloadDurableImport(receipt,{actorId,oldWorkspaceId,oldRevision,isCurrent,hasVolatileWork,storage=globalThis.localStorage,session=globalThis.sessionStorage,location=globalThis.location,retireResumeWriter=()=>()=>{},notice}={}){
  if(receipt?.schema!=='biolens-durable-import-receipt/1'||receipt.actor!==actorId||typeof receipt.id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(receipt.id)||receipt.id===oldWorkspaceId||!Number.isSafeInteger(receipt.revision)||receipt.revision<0||!isCurrent())return false;
  const savedNotice=`Imported workspace ${receipt.id} is saved. Export or finish your unsaved work, then open it from Open workspace.`;
  const resumeKey=`biolens:resume:${actorId}`,target=JSON.stringify({workspaceId:receipt.id});let previousResume,wroteResume=false,completed=false,restoreWriter,recoveryText,previousRecovery,wroteRecovery=false;
  try{
    if(hasVolatileWork()){notice(savedNotice);return false;}
    const recovery={schema:'biolens-import-document-handoff/1',actorId,workspaceId:receipt.id,revision:receipt.revision,oldWorkspaceId,oldRevision,requestId:receipt.requestId};
    // Recovery contains only durable identities. Never persist DNA or drafts here.
    recoveryText=JSON.stringify(recovery);previousRecovery=session.getItem('biolens:import-document-handoff');session.setItem('biolens:import-document-handoff',recoveryText);wroteRecovery=true;
    if(!isCurrent()||hasVolatileWork()){notice(savedNotice);return false;}
    restoreWriter=retireResumeWriter();if(typeof restoreWriter!=='function')throw Error('Original resume writer unavailable.');
    previousResume=storage.getItem(resumeKey);storage.setItem(resumeKey,target);wroteResume=true;
    if(!isCurrent())return false;
    location.reload();completed=true;return true;
  }catch{notice(`Imported workspace ${receipt.id} is saved. Automatic opening could not be completed. Open it from Open workspace; no import was resubmitted.`);return false;}
  finally{if(!completed)restoreWriter?.();if(!completed&&wroteRecovery)try{if(session.getItem('biolens:import-document-handoff')===recoveryText){if(previousRecovery===null)session.removeItem('biolens:import-document-handoff');else session.setItem('biolens:import-document-handoff',previousRecovery);}}catch{}if(!completed&&wroteResume)try{if(storage.getItem(resumeKey)===target){if(previousResume===null)storage.removeItem(resumeKey);else storage.setItem(resumeKey,previousResume);}}catch{}}
}

// Metadata is only recovery/navigation guidance. Even a matching local record
// is consumed only after the ORIGINAL native reader accepted the target body.
export function observeDurableImportRecovery({actorId,workspaceId,workspaceRevision,ownedAccepted=false,session=globalThis.sessionStorage,notice}={}){
  try{const raw=session.getItem('biolens:import-document-handoff');if(typeof raw!=='string'||raw.length>2048)return null;const value=JSON.parse(raw);
    if(value?.schema!=='biolens-import-document-handoff/1'||value.actorId!==actorId||!['workspaceId','oldWorkspaceId','requestId'].every(key=>typeof value[key]==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value[key]))||!['revision','oldRevision'].every(key=>Number.isSafeInteger(value[key])&&value[key]>=0))return null;
    if(workspaceId===value.workspaceId&&Number.isSafeInteger(workspaceRevision)&&workspaceRevision>=value.revision&&ownedAccepted===true){if(session.getItem('biolens:import-document-handoff')===raw)session.removeItem('biolens:import-document-handoff');notice(`Imported workspace opened. Previous workspace ${value.oldWorkspaceId} remains saved in Open workspace.`);return {status:'accepted',workspaceId:value.workspaceId};}
    notice(`Imported workspace ${value.workspaceId} is saved. Open it from Open workspace to retry reading it; previous workspace ${value.oldWorkspaceId} remains saved. No import was resubmitted.`);return {status:'awaiting-native-read',workspaceId:value.workspaceId,oldWorkspaceId:value.oldWorkspaceId};
  }catch{return null;}
}
