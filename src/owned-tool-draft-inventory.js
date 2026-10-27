import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';
import {tools} from '../shared/examples.js';
import {readLosslessJSONObject} from '../shared/lossless-json-object.js';
import {readToolDraftIntent} from '../shared/tool-draft-wrapper.js';
import {workspaceFieldStore} from './workspace-field-owner.js';
const digest=text=>bytesToHex(sha256(new TextEncoder().encode(text)));
/** Declared original optimizer inputs only; never scans or adopts foreign keys.
 * Captures contain fixed fingerprints/receipts, not duplicate scientific data. */
export function createOwnedToolDraftInventory({identity,isCurrent,store=workspaceFieldStore,storage=()=>globalThis.localStorage}){
 const actor=identity?.userId,workspace=identity?.workspaceId,epoch=store.actorVersion(),captures=new WeakMap();
 const current=()=>{try{return typeof actor==='string'&&!!actor&&typeof workspace==='string'&&!!workspace&&store.actorAvailable(actor)&&store.actorVersion()===epoch&&isCurrent()===true&&store.actorAvailable(actor)&&store.actorVersion()===epoch;}catch{return false;}};
 const storageKey=tool=>'biolens:tool-draft:v2:'+JSON.stringify([actor,workspace,'optimization:tool:'+tool,'input']);
 function read(){
  if(!current())return {status:'unavailable',records:[]};const records=[];let partial=false;
  for(const [tool,label]of tools){
   if(!current())return {status:'unavailable',records:[]};const key=storageKey(tool);let raw=null,status='unclassified',reason=null,exportable=false;
   const live=store.inspectToolInput(workspace,'optimization:tool:'+tool);
   try{
    raw=storage().getItem(key);if(!current())return {status:'unavailable',records:[]};
    if(raw===null&&!live)continue;
    if(raw===null){if(live.intent!=='user-edit')continue;status='memory-only';reason='This user-edited input is retained in memory only.';}
    else if(typeof raw!=='string'||raw.length>262144){status='unknown';reason='Original input exceeds its existing local field limit; stored bytes remain unchanged.';}
    else{
     const parsed=readLosslessJSONObject(raw);exportable=true;
     if(['version','value','_biolensDraftIntent'].some(name=>parsed.entries.filter(entry=>entry.key===name).length>1)||parsed.model.version!==2||typeof parsed.model.value!=='string')throw Error('Original input wrapper is unsupported or ambiguous.');
     status=readToolDraftIntent(parsed.model);
     if(live&&(live.storageError||live.value!==parsed.model.value)){status='memory-only';reason='The in-memory input differs from its stored original. Both remain retained.';}
     else if(status==='automatic')continue;
     else if(status==='unclassified')reason='This saved input predates user-edit classification; it may be a default, a historical input or a user draft.';
     else if(status==='unknown')reason='Original input intent is unsupported; its bytes remain unchanged.';
    }
   }catch(error){status=live?.intent==='user-edit'?'memory-only':'unknown';reason=error.message;exportable=typeof raw==='string'&&raw.length<=262144;}
   if(!current())return {status:'unavailable',records:[]};
   const token=Object.freeze({});captures.set(token,{key,tool,memoryOnly:status==='memory-only',fingerprint:typeof raw==='string'&&raw.length<=262144?digest(raw):null,rawAbsent:raw===null,receipt:live?.receipt??null,exportable});
   if(status!=='user-edit')partial=true;
   records.push(Object.freeze({tool,label,userId:actor,workspaceId:workspace,status,reason,token,exportable,canOpen:status==='user-edit'||live?.intent==='user-edit',hasMemoryOnly:status==='memory-only'&&typeof live?.value==='string'}));
  }
  return current()?{status:partial?'partial':'known',records,scope:'declared-optimizer-inputs'}:{status:'unavailable',records:[]};
 }
 function matches(token){
  const capture=token&&captures.get(token);if(!capture||!current()||capture.receipt&&!store.receiptCurrent(capture.receipt))return null;
  try{const raw=storage().getItem(capture.key);if(!current()||capture.receipt&&!store.receiptCurrent(capture.receipt))return null;if(capture.rawAbsent?raw!==null:typeof raw!=='string'||raw.length>262144||digest(raw)!==capture.fingerprint)return null;return {capture,raw};}catch{return null;}
 }
 function memory(token){const capture=token&&captures.get(token);if(!capture?.memoryOnly||!capture.receipt||!current()||!store.receiptCurrent(capture.receipt))return null;const live=store.inspectToolInput(workspace,'optimization:tool:'+capture.tool);return live?.receipt===capture.receipt&&typeof live.value==='string'&&current()?live:null;}
 return Object.freeze({read,observesStorageKey:key=>current()&&(key===null||tools.some(([tool])=>storageKey(tool)===key)),isCurrent:token=>!!matches(token)||!!memory(token),exportOriginal(token){const match=matches(token);return match&&match.capture.exportable?{status:'ready',text:match.raw}:{status:'unavailable'};},exportMemoryInput(token){const live=memory(token);return live?{status:'ready',text:live.value}:{status:'unavailable'};}});
}
