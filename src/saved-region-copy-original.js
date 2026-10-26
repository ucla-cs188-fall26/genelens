// This is a private UI-field adapter, not a submission transport. The owning
// document workflow still captures permission/focus and dispatches its own API.
const schema='biolens-saved-region-copy-original/1';
function valid(value,actor,workspaceId){
 return value&&value.schema===schema&&value.actor===actor&&value.workspaceId===workspaceId&&
  typeof value.operationId==='string'&&value.operationId.length>0&&value.operationId.length<=100&&
  Number.isSafeInteger(value.revision)&&value.revision>=0&&Number.isSafeInteger(value.index)&&value.index>=0&&
  typeof value.sequenceRevisionId==='string'&&value.sequenceRevisionId.length>0;
}
export function createSavedRegionCopyOriginal({store,actor,workspaceId}){
 const epoch=store.actorVersion(),eligible=typeof actor==='string'&&actor.length>0&&typeof workspaceId==='string'&&workspaceId.length>0;
 const actorCurrent=()=>eligible&&store.actorAvailable(actor)&&store.actorVersion()===epoch;
 const entry=actorCurrent()?store.acquire(workspaceId,'saved-annotation-region-copy','input',null):null;
 const current=()=>!!entry&&actorCurrent();
 const captured=new WeakMap();
 function inspect(){
  if(!current())return {status:'unavailable',reason:'The account changed. Inspect this saved region again.'};
  const receipt=store.receipt(entry),value=store.value(entry);
  if(!current()||!store.receiptCurrent(receipt))return {status:'unavailable',reason:'The saved copy request changed.'};
  if(entry.storageError)return {status:'unavailable',reason:'Original copy request storage is unavailable. No new copy was submitted.'};
  if(value===null)return {status:'empty'};
  if(!valid(value,actor,workspaceId))return {status:'unavailable',reason:'An unsupported original copy request is retained unchanged.'};
  const token=Object.freeze({});captured.set(token,{value,receipt});
  return {status:'retained',token,index:value.index,revision:value.revision,sequenceRevisionId:value.sequenceRevisionId};
 }
 function prepare({revision,index,sequenceRevisionId},operationId){
  if(inspect().status!=='empty')return null;
  const value={schema,actor,workspaceId,operationId,revision,index,sequenceRevisionId};
  if(!valid(value,actor,workspaceId)||!current())return null;
  const receipt=store.setWithReceipt(entry,value);
  // A subscriber can change account or overwrite this field synchronously.
  // Admit only the literal persistence receipt, never whichever value is newest.
  if(!current()||!store.receiptCurrent(receipt)||!entry.saved||entry.storageError||store.value(entry)!==value)return null;
  const token=Object.freeze({});captured.set(token,{value,receipt});return token;
 }
 function request(token){
  const capture=token&&captured.get(token);
  if(!capture||!current()||!store.receiptCurrent(capture.receipt)||entry.storageError||!entry.saved||store.value(entry)!==capture.value)return null;
  const value=capture.value;
  return {operationId:value.operationId,savedAnnotationRegion:{revision:value.revision,index:value.index,sequenceRevisionId:value.sequenceRevisionId}};
 }
 function confirmed(token){
  if(!request(token))return false;
  const receipt=store.setWithReceipt(entry,null);
  return current()&&store.receiptCurrent(receipt)&&entry.saved&&!entry.storageError&&store.value(entry)===null;
 }
 return {inspect,prepare,request,confirmed};
}
