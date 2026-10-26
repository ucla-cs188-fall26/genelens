import {readRecoveryEntry,JOURNAL_LIMITS} from '../shared/recovery-journal.js';
import {workspaceFieldStore} from './workspace-field-owner.js';
const prefix='biolens.recovery-archive.v1:';
// Existing journal payload allowance plus the archive writer's timestamp field.
// Paging is a presentation bound; it never deletes or caps stored originals.
const pageBytes=JOURNAL_LIMITS.bytes+128;
export function createOwnedRecoveryArchives({identity,isCurrent,store=workspaceFieldStore,storage=()=>globalThis.localStorage}){
 const actor=identity?.userId,workspace=identity?.workspaceId,epoch=store.actorVersion(),captures=new WeakMap();
 const passive=()=>typeof actor==='string'&&!!actor&&typeof workspace==='string'&&!!workspace&&store.actorAvailable(actor)&&store.actorVersion()===epoch;
 const current=()=>{try{return passive()&&isCurrent?.()===true&&passive();}catch{return false;}};
 const scopePrefix=prefix+encodeURIComponent(actor)+':'+encodeURIComponent(workspace)+':';
 const unavailable=()=>({status:'unavailable',records:[],nextIndex:null,reason:'Verify the current account and workspace before reading local archives.'});
 function readPage(startIndex=0){
  if(!current()||!Number.isSafeInteger(startIndex)||startIndex<0)return unavailable();
  const records=[];let used=0,partial=startIndex>0,nextIndex=null;
  try{
   const backend=storage();if(!current())return unavailable();const length=backend.length;
   for(let index=startIndex;index<length;index++){
    if(!current())return unavailable();const key=backend.key(index);if(!current())return unavailable();
    if(typeof key!=='string'||!key.startsWith(scopePrefix))continue;
    if(records.length===JOURNAL_LIMITS.entries){partial=true;nextIndex=index;break;}
    const raw=backend.getItem(key);if(!current())return unavailable();
    if(typeof raw!=='string'){partial=true;continue;}
    const bytes=raw.length>pageBytes?null:new TextEncoder().encode(raw).length;
    if(bytes===null||bytes>pageBytes){partial=true;records.push({key,owner:{userId:actor,workspaceId:workspace},entry:null,archivedAt:null,token:null,reason:'This original exceeds the existing bounded archive inspection size. Its stored bytes remain unchanged.'});continue;}
    if(used+bytes>pageBytes){partial=true;nextIndex=index;break;}used+=bytes;
    const token=Object.freeze({});captures.set(token,{key,raw});
    let entry=null,archivedAt=null,reason=null;
    try{const value=JSON.parse(raw);archivedAt=value.archivedAt;if(!Number.isFinite(archivedAt)||!['conflict','rejected'].includes(value.status))throw Error('Unsupported archive metadata');entry=readRecoveryEntry(value);if(prefix+entry.key!==key||entry.request.userId!==actor||entry.request.workspaceId!==workspace)throw Error('Archive identity mismatch');}
    catch{entry=null;archivedAt=null;reason='Unrecognized archived original retained unchanged. Export its original bytes for review.';partial=true;}
    records.push({key,owner:{userId:actor,workspaceId:workspace},entry,archivedAt,token,reason});
   }
   if(!current())return unavailable();
   if(backend.length!==length)partial=true;
   if(!current())return unavailable();
   return {status:partial?'partial':'known',records,nextIndex,startIndex,scope:'observed-live-archive-page',limits:{entries:JOURNAL_LIMITS.entries,bytes:pageBytes}};
  }catch{return {status:'unavailable',records:[],nextIndex:null,reason:'Local archive storage is unavailable. Stored originals were not changed.'};}
 }
 function exportOriginal(token){
  const capture=token&&captures.get(token);if(!capture||!current())return {status:'unavailable'};
  try{const raw=storage().getItem(capture.key);if(!current()||raw!==capture.raw)return {status:'stale'};return {status:'ready',text:capture.raw,workspaceId:workspace,userId:actor};}catch{return {status:'unavailable'};}
 }
 return Object.freeze({readPage,exportOriginal,isCurrent:current});
}
