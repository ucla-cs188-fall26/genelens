import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {ordinarySurfaceIds} from '../shared/workspace-command-surfaces.js';
import {createOrdinarySurfaceFocus} from './ordinary-surface-focus.js';

// Declared entry policy, not render/mount order: retain an explicit current
// owner first; otherwise prefer the selected scientific/history task, then
// inspector, automatic context, collection. Raw Studio flags are never edited.
const entryPriority=Object.freeze(['history','tool','inspector','automatic','collection','evidence']);
function declaredScrollOwner(node){const child=node.querySelector?.(':scope > [data-ordinary-scroll-owner]');return child?.parentElement===node&&node.contains?.(child)?child:node;}

/** Private presentation arbitration. Never changes selected tool, saved DNA,
 * field stores, jobs, deliberate dock or pinned cards. No frame polling. */
export function useWorkspaceSurfaces({owner,dismissalScope,layout,modal,isCurrent,runLocalPresentation,onBlocked,toolKey='',openStates={},rootRef,focusOwner=owner,isFocusCurrent=()=>true}){
 const scopedDismissalOwner=useMemo(()=>({}),[dismissalScope?.actorId,dismissalScope?.workspaceId,dismissalScope?.session,dismissalScope?.historyIndex]);
 // Navigation generations retire commands and focus authority, but do not undo
 // an explicit Close. This memory contains visibility flags only, never data,
 // source permissions, callbacks, scientific forms or queued actions.
 const dismissalOwner=dismissalScope?scopedDismissalOwner:owner;
 const token=useMemo(()=>({owner,layout}),[owner,layout]),lifetime=useRef(null),committed=useRef(null),intent=useRef(null),pendingWrites=useRef(new Map()),[claim,setClaim]=useState(null),positions=useRef(new WeakMap()),ownerClaims=useRef(new WeakMap());
 const [closed,setClosed]=useState(null),closedMemory=useRef(new WeakMap()),renderClosed=closed?.token===token?closed.ids:closedMemory.current.get(dismissalOwner)?.get(layout);
 const remembered=ownerClaims.current.get(owner),entryOwner=remembered?.has(layout)?remembered.get(layout):entryPriority.find(id=>openStates[id])??null;
 const renderOwner=claim?.token===token?claim.id:entryOwner;
 const registrations=useMemo(()=>new Map(ordinarySurfaceIds.map(id=>[id,{id,token,node:null,scrollNode:null,listen:null,visible:false,key:null}])),[token]);
 const current=()=>{try{return lifetime.current===token&&committed.current?.token===token&&committed.current.isCurrent()===true;}catch{return false;}};
 const cache=()=>{let layouts=positions.current.get(owner);if(!layouts){layouts=new Map();positions.current.set(owner,layouts);}if(!layouts.has(layout))layouts.set(layout,new Map());return layouts.get(layout);};
 const keyFor=id=>id==='tool'?'tool:'+committed.current.toolKey:id;
 const capture=()=>{if(!current())return;for(const record of registrations.values())if(record.node&&record.scrollNode&&record.visible&&record.node.hidden!==true)cache().set(record.key,record.scrollNode.scrollTop);};
 const detach=record=>{if(record.listen)record.scrollNode?.removeEventListener?.('scroll',record.listen);record.node=null;record.scrollNode=null;record.listen=null;record.visible=false;record.key=null;};
 const reconcile=record=>{
  if(!current()||!record.node)return;
  const node=record.node,scrollNode=record.scrollNode,shown=node.hidden!==true,key=keyFor(record.id);
  if(shown&&(!record.visible||record.key!==key)){
   const saved=cache().get(key);if(Number.isFinite(saved)&&scrollNode.scrollTop!==saved)scrollNode.scrollTop=saved;
   cache().set(key,scrollNode.scrollTop);
  }
  record.key=key;record.visible=shown;
 };
 const focus=useRef(null);
 useInsertionEffect(()=>{lifetime.current=token;return()=>{for(const record of registrations.values())detach(record);if(lifetime.current===token)lifetime.current=null;if(committed.current?.token===token)committed.current=null;};},[token,registrations]);
 useLayoutEffect(()=>{committed.current={token,layout,modal,isCurrent,isFocusCurrent,runLocalPresentation,onBlocked,toolKey,openStates};pendingWrites.current.clear();if(intent.current?.token!==token)intent.current={token,id:renderOwner};if(layout==='immersive'&&current()&&!ownerClaims.current.get(owner)?.has(layout)){let layouts=ownerClaims.current.get(owner);if(!layouts){layouts=new Map();ownerClaims.current.set(owner,layouts);}layouts.set(layout,renderOwner);}});
 useLayoutEffect(()=>{const value=createOrdinarySurfaceFocus({document:globalThis.document,isCurrent:()=>current()&&committed.current.isFocusCurrent()===true,mayRestore:()=>!committed.current.modal,readRoot:()=>rootRef?.current,readSurface:id=>registrations.get(id)?.node});focus.current=value;return()=>{value.dispose();if(focus.current===value)focus.current=null;};},[token,registrations,rootRef,focusOwner]);
 const refs=useMemo(()=>Object.fromEntries([...registrations].map(([id,record])=>[id,node=>{
  if(record.node===node)return;
  detach(record);if(!node||lifetime.current!==token)return;record.node=node;const scrollNode=declaredScrollOwner(node);record.scrollNode=scrollNode;
  const listen=()=>{if(!current()||record.node!==node||record.scrollNode!==scrollNode||record.listen!==listen||node.hidden===true||!record.visible)return;cache().set(record.key,scrollNode.scrollTop);};record.listen=listen;scrollNode.addEventListener?.('scroll',listen,{passive:true});
  reconcile(record);
  return()=>{if(record.node===node&&record.scrollNode===scrollNode&&record.listen===listen)detach(record);};
 }])),[registrations,token]);
 useLayoutEffect(()=>{
  if(!current())return;
  for(const record of registrations.values()){
   reconcile(record);
  }
 });
 // Modal suspension is not a user close. Checked/toggle semantics describe
 // the underlying ordinary owner; only the rendered projection is suspended.
 const owned=(id,open)=>!!open&&!renderClosed?.has(id)&&(layout!=='immersive'||renderOwner===id);
 const visible=(id,open)=>owned(id,open)&&(layout!=='immersive'||!modal);
 const readVisible=(id,open)=>!!open&&!closedMemory.current.get(dismissalOwner)?.get(layout)?.has(id)&&(layout!=='immersive'||(intent.current?.token===token?intent.current.id:renderOwner)===id);
 function suppress(id,value){let layouts=closedMemory.current.get(dismissalOwner);if(!layouts){layouts=new Map();closedMemory.current.set(dismissalOwner,layouts);}const ids=new Set(layouts.get(layout));if(value)ids.add(id);else ids.delete(id);layouts.set(layout,ids);setClosed({token,ids});}
 function writeClaim(id){if(layout!=='immersive'){intent.current={token,id};return;}let layouts=ownerClaims.current.get(owner);if(!layouts){layouts=new Map();ownerClaims.current.set(owner,layouts);}layouts.set(layout,id);const next={token,id};intent.current=next;setClaim(previous=>previous?.token===token&&previous.id===id?previous:next);}
 function guarded(callback,{idle=true}={}){
  if(!current())return false;
  const apply=()=>{if(!current())return false;capture();callback();return true;};
  try{return idle?committed.current.runLocalPresentation(apply):apply();}
  catch(error){if(current())committed.current.onBlocked?.(error?.message||'Finish the active gesture or composition first.');return false;}
 }
 function activate(surface){return !surface?current():guarded(()=>{if(surface.kind==='ordinary'){focus.current?.capture(surface.id);if(surface.intent!=='toggle'){suppress(surface.id,false);writeClaim(surface.id);}}});}
 function change(id,value,open,writer){return guarded(()=>{const raw=pendingWrites.current.has(id)?pendingWrites.current.get(id):committed.current.openStates[id]??open,before=readVisible(id,raw),next=typeof value==='function'?value(before):value;if(next){focus.current?.capture(id);suppress(id,false);writeClaim(id);}else if(intent.current?.token===token&&intent.current.id===id)writeClaim(null);pendingWrites.current.set(id,!!next);writer(!!next);},{idle:false});}
 function dismiss(id){if(!current()||committed.current.modal)return false;const target=id||intent.current?.id;if(!target||!readVisible(target,committed.current.openStates[target]))return false;return guarded(()=>{suppress(target,true);if(layout==='immersive')writeClaim(null);focus.current?.restore(target);});}
 return {visible,owned,readVisible,activate,change,dismiss,isCurrent:current,root:()=>rootRef?.current,refs};
}
