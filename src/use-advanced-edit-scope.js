import {useInsertionEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {workspaceFieldStore} from './workspace-field-owner.js';
import {readSelectionIntent} from '../shared/selection-intent.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';

const fields=state=>state&&[state.genome,state.chrom,state.start,state.sequence,state.reference,state.sequenceRevision?.id,declaredSourceVersion(state),state.browsingReference===true];
const same=(a,b)=>!!a&&!!b&&a.every((value,index)=>Object.is(value,b[index]));
const mutation=event=>event&&['edit','batch','load','restore'].includes(event.type);
function sourceEvent(work,historyIndex){
 const count=historyIndex===null?work?.revision:historyIndex;
 if(!Number.isSafeInteger(count)||count<0||!Array.isArray(work?.events)||count>work.events.length)return null;
 for(let index=count-1;index>=0;index--)if(mutation(work.events[index]))return work.events[index].id;
 return null;
}
function sourceGuard(work,documentState,historyIndex){
 const count=historyIndex===null?work?.revision:historyIndex,head=fields(work?.state),shown=fields(documentState);
 if(!Number.isSafeInteger(count)||count<0||!Array.isArray(work?.events)||count>work.events.length||!head||!shown)return()=>false;
 const prefix=Array.from({length:count},(_,index)=>work.events[index]?.id),id=work.id;
 if(prefix.some(value=>typeof value!=='string'||!value))return()=>false;
 return context=>{
  const current=context?.work;
  if(current?.id!==id||!Number.isSafeInteger(current.revision)||current.revision<count||!Array.isArray(current.events)||current.events.length<current.revision||!prefix.every((value,index)=>current.events[index]?.id===value)||!same(shown,fields(context.documentState??current.state)))return false;
  if(historyIndex!==null)return true;
  if(!same(head,fields(current.state)))return false;
  for(let index=count;index<current.revision;index++){const event=current.events[index];if(!event||typeof event.id!=='string'||typeof event.type!=='string'||mutation(event))return false;}
  return true;
 };
}

/** Always mounted in App. Scope is READ/presentation, never DNA permission.
 * Every actual raw advanced-open writer must use setOpen; task exits use retire.
 * Original buffers remain outside this transient scope. */
export function useAdvancedEditScope({owner,work,documentState=work?.state,actorId,authSession,generation,historyIndex,selectionIntent,open,writeOpen,readCurrent}){
 const epoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
 const opening=useRef({}),[openingState,publishOpening]=useState(opening.current),committed=useRef(null);
 const head=fields(work?.state),shown=fields(documentState),event=sourceEvent(work,historyIndex);
 const physicalIdentity=useMemo(()=>({}),[actorId,authSession,epoch,generation,historyIndex,work?.id,event,head?.[0],head?.[1],head?.[2],historyIndex===null?head?.[3]:null,historyIndex===null?head?.[4]:null,historyIndex===null?head?.[5]:null,historyIndex===null?head?.[6]:null,shown?.[0],shown?.[1],shown?.[2],shown?.[3],shown?.[4],shown?.[5],shown?.[6],shown?.[7]]);
 const sourceOwner=useMemo(()=>({}),[owner,physicalIdentity]);
 const guard=useMemo(()=>sourceGuard(work,documentState,historyIndex),[sourceOwner]);
 let captured=null;try{captured=selectionIntent?.capture();}catch{}
 const selection=useMemo(()=>captured,[sourceOwner,selectionIntent,captured?.generation]);
 const sourceToken=useMemo(()=>({}),[sourceOwner,openingState,open]);
 const token=useMemo(()=>({}),[sourceToken,selectionIntent,selection?.generation]);
 useInsertionEffect(()=>{const entry={token,sourceToken,readCurrent,writeOpen,open};committed.current=entry;return()=>{if(committed.current===entry)committed.current=null;};});
  function check(expected,expectedToken,requireSelection){
   try{
    const entry=committed.current;
    const passive=()=>!!owner&&['object','function'].includes(typeof owner)&&!!authSession&&typeof authSession==='object'&&typeof actorId==='string'&&!!actorId&&Number.isSafeInteger(generation)&&generation>=0&&expected===expectedToken&&entry?.sourceToken===sourceToken&&(!requireSelection||entry.token===token&&readSelectionIntent(selection)&&selectionIntent.isCurrent(selection))&&committed.current===entry&&entry.open===true&&opening.current===openingState&&workspaceFieldStore.actorAvailable(actorId)&&workspaceFieldStore.actorVersion()===epoch;
    const valid=context=>context?.verified===true&&context.canRead===true&&context.actorId===actorId&&context.authSession===authSession&&context.generation===generation&&context.historyIndex===historyIndex&&guard(context);
    if(!passive()||typeof entry.readCurrent!=='function')return false;
    const first=entry.readCurrent();if(!passive()||!valid(first))return false;
    const last=entry.readCurrent();return passive()&&valid(last)&&passive();
   }catch{return false;}
  }
 const scope=useMemo(()=>Object.freeze({owner:token,isCurrent:expected=>check(expected,token,true)}),[token]);
 // This READ-only source/opening capability is not a selection or write grant.
 // Numeric own-echo adoption additionally requires its exact private write receipt.
 const sourceScope=useMemo(()=>Object.freeze({owner:sourceToken,isCurrent:expected=>check(expected,sourceToken,false)}),[sourceToken]);
 const controls=useMemo(()=>{
  const retire=()=>{if(!committed.current)return false;const next={};opening.current=next;publishOpening(next);return true;};
  return {retire,setOpen(value){const entry=committed.current;if(!entry||typeof entry.writeOpen!=='function')return;retire();return entry.writeOpen(value);}};
 },[]);
 // Opaque reset identity only: unlike sourceScope.owner it excludes opening.
 // It is not a persisted key or an authority/currentness predicate.
 return {...controls,scope,sourceScope,sourceIdentity:physicalIdentity};
}
