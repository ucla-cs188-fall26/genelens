// This is a private UI-field adapter, not a submission transport. The owning
// document workflow still captures permission/focus and dispatches its own API.
const schema='biolens-saved-region-copy-original/1';
function valid(value,actor,workspaceId){
 return value&&value.schema===schema&&value.actor===actor&&value.workspaceId===workspaceId&&
  typeof value.operationId==='string'&&value.operationId.length>0&&value.operationId.length<=100&&
  Number.isSafeInteger(value.revision)&&value.revision>=0&&Number.isSafeInteger(value.index)&&value.index>=0&&
  typeof value.sequenceRevisionId==='string'&&value.sequenceRevisionId.length>0;
}
export function createSavedRegionCopyOriginal({store,actor,workspaceId,storage=()=>globalThis.localStorage}){
 const epoch=store.actorVersion(),eligible=typeof actor==='string'&&actor.length>0&&typeof workspaceId==='string'&&workspaceId.length>0;
 const actorCurrent=()=>eligible&&store.actorAvailable(actor)&&store.actorVersion()===epoch;
 const entry=actorCurrent()?store.acquire(workspaceId,'saved-annotation-region-copy','input',null):null;
 const current=()=>!!entry&&actorCurrent();
 const captured=new WeakMap();
 function persisted(){
  try{
   const raw=storage().getItem(entry.storageKey);
   if(raw===null)return {empty:true};
   const wrapper=JSON.parse(raw);
   if(!wrapper||typeof wrapper!=='object'||Array.isArray(wrapper)||wrapper.version!==2||!Object.hasOwn(wrapper,'value')||Object.keys(wrapper).some(key=>!['version','value','updatedAt'].includes(key)))return null;
   return {value:wrapper.value};
  }catch{return null;}
 }
 function inspect(){
  if(!current())return {status:'unavailable',reason:'The account changed. Inspect this saved region again.'};
  const receipt=store.receipt(entry),value=store.value(entry),disk=persisted();
  if(!current()||!store.receiptCurrent(receipt))return {status:'unavailable',reason:'The saved copy request changed.'};
  if(entry.storageError||!disk||(!disk.empty&&JSON.stringify(disk.value)!==JSON.stringify(value)))return {status:'unavailable',reason:'Original copy request storage is unavailable or unsupported. Its original bytes remain unchanged.'};
  if(value===null)return {status:'empty'};
  if(!valid(value,actor,workspaceId))return {status:'unavailable',reason:'An unsupported original copy request is retained unchanged.'};
  const token=Object.freeze({});captured.set(token,{value,receipt,serialized:JSON.stringify(value)});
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
  const disk=persisted();
  if(!disk||disk.empty||JSON.stringify(disk.value)!==JSON.stringify(value)||!current()||!store.receiptCurrent(receipt))return null;
  const token=Object.freeze({});captured.set(token,{value,receipt,serialized:JSON.stringify(value)});return token;
 }
 function request(token){
  const capture=token&&captured.get(token);
  if(!capture||!current()||!store.receiptCurrent(capture.receipt)||entry.storageError||!entry.saved||store.value(entry)!==capture.value||JSON.stringify(capture.value)!==capture.serialized)return null;
  const value=capture.value;
  return {operationId:value.operationId,savedAnnotationRegion:{revision:value.revision,index:value.index,sequenceRevisionId:value.sequenceRevisionId}};
 }
 function confirmed(token){
  if(!request(token))return false;
  const receipt=store.setWithReceipt(entry,null);
  return current()&&store.receiptCurrent(receipt)&&entry.saved&&!entry.storageError&&store.value(entry)===null;
 }
 return {inspect,prepare,request,confirmed,subscribe:listener=>entry?store.subscribe(entry,listener):()=>{},snapshot:()=>current()?store.receipt(entry):null};
}
