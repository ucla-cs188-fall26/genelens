import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {workspaceFieldStore as store} from './workspace-field-owner.js';
import {createOwnedConflictReferences} from './owned-conflict-references.js';
const blocked=Object.freeze({read:()=>({phase:'unconfirmed',reason:'The original reference is unavailable in this view. No new resolution can be sent.'}),readAll:()=>({status:'unavailable'}),retain:()=>null,claimCurrent:()=>false,claimOwned:()=>false,abandon:()=>false,reconcile:()=>false,exportOriginal:()=>({status:'unavailable'}),isCurrent:()=>false,subscribe:()=>()=>{},getSnapshot:()=>0});
/** Stable private storage, distinct committed READ and original WRITE captures. */
export function useConflictResolutionReferences({workspaceId,userId,sourceScope}){
 const epoch=useSyncExternalStore(store.subscribeActor,store.actorVersion,store.actorVersion),owner=sourceScope?.owner,reader=sourceScope?.isReadCurrent??sourceScope?.isCurrent,writer=sourceScope?.isCurrent;
 const base=useMemo(()=>createOwnedConflictReferences({store,workspaceId,userId,isCurrent:()=>true}),[workspaceId,userId,epoch]);
 const context=useMemo(()=>({owner,reader,writer}),[base,owner]),committed=useRef(null),[ready,setReady]=useState(null);
 const facade=useMemo(()=>{
  if(!base||!owner||typeof reader!=='function'||typeof writer!=='function')return blocked;
  const same=()=>committed.current===context&&store.actorAvailable(userId)&&store.actorVersion()===epoch;
  const current=write=>{try{return same()&&(write?context.writer:context.reader)(owner)===true&&same();}catch{return false;}};
  return Object.freeze({
   read:conflict=>current(false)?base.read(conflict):blocked.read(),readAll:()=>current(false)?base.readAll():blocked.readAll(),
   retain(input){if(!current(true))return null;const token=base.retain(input);if(token&&!current(true)){base.abandon(token);return null;}return token;},
   claimCurrent:token=>current(true)&&base.claimCurrent(token)&&current(true)&&base.claimOwned(token)&&same(),
   claimOwned:token=>same()&&base.claimOwned(token),abandon:base.abandon,
   reconcile(work){return current(false)&&base.reconcile(work)&&current(false);},
   exportOriginal(){if(!current(false))return {status:'unavailable'};const result=base.exportOriginal();return current(false)?result:{status:'stale'};},
   isCurrent:()=>current(true),isReadable:()=>current(false),subscribe:base.subscribe,getSnapshot:base.getSnapshot,
  });
 },[base,context]);
 useInsertionEffect(()=>{committed.current=context;return()=>{if(committed.current===context)committed.current=null;};},[context]);
 useLayoutEffect(()=>{let available=false;try{available=committed.current===context&&typeof context.reader==='function'&&context.reader(context.owner)===true&&committed.current===context;}catch{}setReady(previous=>available?context:previous===null?previous:null);},[context]);
 return ready===context?facade:blocked;
}
