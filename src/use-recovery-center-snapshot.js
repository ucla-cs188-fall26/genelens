import {useEffect,useInsertionEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {workspaceFieldStore as store} from './workspace-field-owner.js';
import * as journal from './recovery-journal.js';
import {subscribeRecoveryJournal,recoveryJournalSnapshot,recoveryArchiveSnapshot} from './recovery-journal-observation.js';
import {createOwnedConflictReferences} from './owned-conflict-references.js';
import {createOwnedRecoveryArchives} from './owned-recovery-archives.js';
import {createOwnedToolDraftInventory} from './owned-tool-draft-inventory.js';
import {readSketchPreparation} from '../shared/sketch-preparation-draft.js';
import {MOTIF_BATCH_PANEL,readMotifPreparation} from '../shared/motif-annotation-preparation.js';
import {originalOperationInventory} from '../shared/original-operation-inventory.js';
import {recoveryCenterSnapshot} from '../shared/recovery-center-snapshot.js';
const noSubscribe=()=>()=>{},zero=()=>0;
const preparationExports=new WeakMap();

function useExpectedPreparation({kind,panel,fieldOwner,actor,epoch,context,ready,current}){
 const entry=current()&&store.actorAvailable(actor)&&store.actorVersion()===epoch?store.acquire(fieldOwner,panel,'input',null):null;
 const receipt=useSyncExternalStore(listener=>entry?store.subscribe(entry,listener):()=>{},()=>entry?store.receipt(entry):null);
 return useMemo(()=>{
  if(!entry||!current()||!store.receiptCurrent(receipt))return {kind,parsed:{status:'unavailable'}};
  let raw=store.value(entry),unknown=false,reason=null,originalText=null;
  try{
   const text=localStorage.getItem(entry.storageKey);
   if(typeof text==='string'&&text.length<=262144)originalText=text;
   if(text!==null){if(text.length>262144)throw Error('Original preparation exceeds its existing field limit.');const wrapper=JSON.parse(text);if(wrapper?.version!==2||!Object.hasOwn(wrapper,'value')||JSON.stringify(wrapper.value)!==JSON.stringify(raw))throw Error('Original preparation storage is unsupported.');}
   else if(raw!==null)throw Error('Original preparation has no matching retained storage.');
   if(entry.storageError||entry.legacyQuarantined)throw Error('Original preparation storage is unavailable or unowned legacy data.');
  }catch(error){unknown=true;reason=error.message;}
  if(!current()||!store.receiptCurrent(receipt))return {kind,parsed:{status:'unavailable'}};
  const identity=JSON.parse(fieldOwner),owner={userId:identity[0],workspaceId:identity[1]};
  const parsed=unknown?{status:'unknown',reason}:kind==='motif-match-batch'?readMotifPreparation(raw,owner):readSketchPreparation(raw,owner,kind);
  const exportToken=entry.legacyQuarantined?null:Object.freeze({});
  if(exportToken)preparationExports.set(exportToken,{entry,receipt,originalText,raw});
  return {kind,raw,parsed,receipt,originalText,exportToken};
 },[entry,receipt,epoch,context,ready]);
}

/** One committed read scope. This hook creates no mutation or retry authority. */
export function useRecoveryCenterSnapshot({identity,scope,events=[],conflicts,savedCopy,syncPaused=false,readCurrentWork}){
 const epoch=useSyncExternalStore(store.subscribeActor,store.actorVersion,store.actorVersion),actor=identity?.userId,workspace=identity?.workspaceId;
 const context=useMemo(()=>({}),[actor,workspace,epoch,scope?.owner]),committed=useRef(null),[ready,setReady]=useState(null),[page,setPage]=useState(null);
 const passive=()=>typeof actor==='string'&&!!actor&&typeof workspace==='string'&&!!workspace&&store.actorAvailable(actor)&&store.actorVersion()===epoch&&committed.current===context;
 const owned=()=>{try{return passive()&&scope?.isCurrent(scope.owner)===true&&passive();}catch{return false;}};
 const current=()=>ready===context&&owned();
 useInsertionEffect(()=>{committed.current=context;return()=>{if(committed.current===context)committed.current=null;};},[context]);
 // Parent layout effects commit the editor/history read owner. Sample only
 // afterward; a child layout check observes the previous history index.
 useEffect(()=>{setReady(owned()?context:null);},[context]);
 const fieldOwner=JSON.stringify([actor,workspace]);
 const numeric=useExpectedPreparation({kind:'numeric-points',panel:'sketch-preparation:numeric-points',fieldOwner,actor,epoch,context,ready,current});
 const viewport=useExpectedPreparation({kind:'viewport-note',panel:'sketch-preparation:viewport-note',fieldOwner,actor,epoch,context,ready,current});
 const inline=useExpectedPreparation({kind:'inline-highlight',panel:'sketch-preparation:inline-highlight',fieldOwner,actor,epoch,context,ready,current});
 const motif=useExpectedPreparation({kind:'motif-match-batch',panel:MOTIF_BATCH_PANEL,fieldOwner,actor,epoch,context,ready,current});
 const records=useMemo(()=>[numeric,viewport,inline,motif],[numeric,viewport,inline,motif]);
 const toolSubscribe=useMemo(()=>listener=>store.subscribeToolInputs(workspace,listener),[workspace,context]);
 const toolSnapshot=useMemo(()=>()=>store.toolInputsSnapshot(workspace),[workspace,context]);
 const toolVersion=useSyncExternalStore(toolSubscribe,toolSnapshot,toolSnapshot);
 const toolReader=useMemo(()=>current()?createOwnedToolDraftInventory({identity:{userId:actor,workspaceId:workspace},isCurrent:current}):null,[context,ready]);
 const [toolStorageVersion,setToolStorageVersion]=useState(null);
 useEffect(()=>{if(!toolReader||typeof window==='undefined')return;const change=event=>{if(toolReader.invalidateStorageKey(event.key))setToolStorageVersion({});};window.addEventListener('storage',change);return()=>window.removeEventListener('storage',change);},[toolReader]);
 const toolDrafts=useMemo(()=>toolReader?.read()??{status:'unavailable',records:[]},[context,ready,toolReader,toolVersion,toolStorageVersion]);
 const subscribe=useMemo(()=>listener=>subscribeRecoveryJournal({userId:actor,workspaceId:workspace},listener),[actor,workspace]);
 const journalVersion=useSyncExternalStore(subscribe,recoveryJournalSnapshot,recoveryJournalSnapshot);
 const archiveVersion=useSyncExternalStore(subscribe,recoveryArchiveSnapshot,recoveryArchiveSnapshot);
 const local=useMemo(()=>{if(!current())return {status:'unavailable',entries:[]};try{const entries=journal.list({userId:actor,workspaceId:workspace});return current()?{status:'known',entries}:{status:'unavailable',entries:[]};}catch(error){return {status:'unavailable',entries:[],reason:error.message};}},[context,ready,journalVersion]);
 // Same original private entry, an independent READ facade; WRITE methods never
 // leave this hook and no modal opening is borrowed by the minimized badge.
 const references=useMemo(()=>current()?createOwnedConflictReferences({store,userId:actor,workspaceId:workspace,isCurrent:current}):null,[context,ready]);
 const referenceVersion=useSyncExternalStore(references?.subscribe??noSubscribe,references?.getSnapshot??zero,references?.getSnapshot??zero);
 const resolutions=useMemo(()=>{if(!current()||!references)return {status:'unavailable'};const result=references.readAll();if(!current())return {status:'unavailable'};return result.status==='known'?{status:'known',originals:result.record.originals}:result;},[context,ready,references,referenceVersion]);
 const copyVersion=useSyncExternalStore(savedCopy?.subscribe??noSubscribe,savedCopy?.snapshot??zero,savedCopy?.snapshot??zero);
 const copy=useMemo(()=>{if(!current()||!savedCopy)return {status:'unavailable'};const result=savedCopy.inspect();if(!current())return {status:'unavailable'};if(result.status==='empty')return {status:'absent'};if(result.status!=='retained')return {status:'unavailable',reason:result.reason};const request=savedCopy.request(result.token);return request&&current()?{status:'known',original:{...result,operationId:request.operationId}}:{status:'unavailable'};},[context,ready,savedCopy,copyVersion]);
 const archiveReader=useMemo(()=>current()?createOwnedRecoveryArchives({identity:{userId:actor,workspaceId:workspace},isCurrent:current}):null,[context,ready]);
 const pageIndex=page?.owner===context?page.index:0;
 const archives=useMemo(()=>archiveReader?.readPage(pageIndex)??{status:'unavailable',records:[]},[context,ready,archiveReader,pageIndex,archiveVersion]);
 const inventory=useMemo(()=>{
  if(!current()||local.status!=='known')return {queued:[],unknown:[],status:'unavailable'};
  const result=originalOperationInventory({userId:actor,workspaceId:workspace},records.map(record=>[record.kind,record.raw]),local.entries,events);
  return current()?{...result,status:'known'}:{queued:[],unknown:[],status:'unavailable'};
 },[context,ready,records,local,events]);
 // The original server workspace schema omits conflicts until the first one is
 // recorded. Only omission means absent; explicit malformed data stays unknown.
 const snapshot=useMemo(()=>current()?recoveryCenterSnapshot({identity:{userId:actor,workspaceId:workspace},journal:local,preparations:{status:records.every(record=>['known','absent','unknown'].includes(record.parsed.status))?'known':'unavailable',records},toolDrafts,unknownPreparations:{status:inventory.status,references:inventory.unknown},resolutionReferences:resolutions,savedCopy:copy,serverConflicts:conflicts===undefined?{status:'absent'}:Array.isArray(conflicts)?{status:'known',records:conflicts}:{status:'unavailable'},archives,syncPaused}):recoveryCenterSnapshot(),[context,ready,local,records,toolDrafts,inventory,resolutions,copy,conflicts,archives,syncPaused]);
 function isItemCurrent(item){
  if(!current()||!Object.values(snapshot.groups).some(group=>group.items.includes(item)))return false;
  try{
   if(item.kind==='journal'){
    const matches=journal.list({userId:actor,workspaceId:workspace}).filter(entry=>entry.key===item.original.key);
    return current()&&matches.length===1&&JSON.stringify(matches[0])===JSON.stringify(item.original);
   }
   if(item.kind==='tool-input')return toolReader?.isCurrent(item.original.token)===true&&current();
   if(item.kind==='preparation'||item.kind==='unrecognized-preparation'){
    const record=item.original;if(!store.receiptCurrent(record.receipt))return false;const capture=record.exportToken&&preparationExports.get(record.exportToken);
    if(capture&&localStorage.getItem(capture.entry.storageKey)!==capture.originalText)return false;
    return current()&&store.receiptCurrent(record.receipt);
   }
   if(item.kind==='unknown-preparation')return current()&&records.every(record=>!record.receipt||store.receiptCurrent(record.receipt));
   if(item.kind==='conflict-resolution')return current()&&references?.getSnapshot()===referenceVersion&&current()&&references.getSnapshot()===referenceVersion;
   if(item.kind==='saved-region-copy')return current()&&savedCopy?.snapshot()===copyVersion&&current()&&savedCopy.snapshot()===copyVersion;
   if(item.kind==='server-conflict'){
    const live=readCurrentWork?.();if(!current()||live?.id!==workspace||!Array.isArray(live.conflicts))return false;
    const matches=live.conflicts.filter(conflict=>conflict.id===item.original.id);return matches.length===1&&JSON.stringify(matches[0])===JSON.stringify(item.original)&&current();
   }
   return current(); // Archive export performs its exact original-byte check.
  }catch{return false;}
 }
 return {owner:context,snapshot,inventory,preparations:records,journal:local,archives,isCurrent:current,
  isItemCurrent,
  nextArchivePage(){if(current()&&archives.nextIndex!==null)setPage({owner:context,index:archives.nextIndex});},
  firstArchivePage(){if(current())setPage({owner:context,index:0});},
  exportArchive(token){if(!current()||!archiveReader)return {status:'unavailable'};const result=archiveReader.exportOriginal(token);return current()?result:{status:'stale'};},
  exportToolInput(token){if(!current()||!toolReader)return {status:'unavailable'};const result=toolReader.exportOriginal(token);return current()?result:{status:'stale'};},
  exportMemoryToolInput(token){if(!current()||!toolReader)return {status:'unavailable'};const result=toolReader.exportMemoryInput(token);return current()?result:{status:'stale'};},
  exportResolutionReferences(){if(!current()||!references)return {status:'unavailable'};const result=references.exportOriginal();return current()?result:{status:'stale'};},
  exportPreparation(token){
   const capture=token&&preparationExports.get(token);if(!capture||!current()||!store.receiptCurrent(capture.receipt)||store.value(capture.entry)!==capture.raw)return {status:'unavailable'};
   try{const raw=localStorage.getItem(capture.entry.storageKey);if(raw!==capture.originalText||!current()||!store.receiptCurrent(capture.receipt))return {status:'stale'};return {status:'ready',text:capture.originalText??JSON.stringify(capture.raw),storage:capture.originalText===null?'memory-only':'original-stored-bytes'};}catch{return {status:'unavailable'};}
  },
 };
}
