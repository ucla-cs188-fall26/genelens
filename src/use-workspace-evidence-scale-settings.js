import {useInsertionEffect,useMemo,useRef} from 'react';
import {createSettingsSourceGuard} from '../shared/settings-source-guard.js';
import {advanceEvidenceScaleReceipt} from '../shared/evidence-scale-receipt-epoch.js';
import {useEvidenceScaleSettingsCatalog} from './use-evidence-scale-settings-catalog.js';

/** Root adapter for actual trackData evidence, never saved-overlay membership. */
export function useWorkspaceEvidenceScaleSettings({owner,workspaceId,tracks,readOnly,work,historyIndex,referenceIntent,layout,readWork,readHistory,isCurrent}){
 const presentationOwner=useMemo(()=>({}),[owner,workspaceId,referenceIntent?.token,layout,readOnly]);
 const committed=useRef(null),lifetime=useRef(null);
 const previous=committed.current?.presentationOwner===presentationOwner?committed.current.receipt:null;
 const guard=useMemo(()=>createSettingsSourceGuard(work),[work]),receipt=useMemo(()=>advanceEvidenceScaleReceipt(previous,work,historyIndex),[previous,work,historyIndex]),epoch=receipt?.epoch??null;
 useInsertionEffect(()=>{committed.current={presentationOwner,workspaceId,tracks,readOnly,historyIndex,referenceIntent,readWork,readHistory,isCurrent,guard,receipt};});
 useInsertionEffect(()=>{lifetime.current=presentationOwner;return()=>{if(lifetime.current===presentationOwner)lifetime.current=null;};},[presentationOwner]);
 function current(){
  try{
   const value=committed.current;
   if(!owner||typeof owner!=='object'||lifetime.current!==presentationOwner||value?.presentationOwner!==presentationOwner||value.isCurrent?.()!==true||!value.referenceIntent?.token||value.referenceIntent.isCurrent?.()!==true||value.readHistory?.()!==value.historyIndex)return null;
   const live=value.readWork?.(),next=value.receipt&&advanceEvidenceScaleReceipt(value.receipt,live,value.historyIndex);
   if(live?.id!==value.workspaceId||!next||next.epoch!==value.receipt.epoch||value.guard(live)!==true)return null;
   return {workspaceId:value.workspaceId,tracks:value.tracks,readOnly:value.readOnly,authorityEpoch:next.epoch};
  }catch{return null;}
 }
 return useEvidenceScaleSettingsCatalog({owner:presentationOwner,workspaceId,tracks,readOnly,authorityEpoch:epoch,readCurrent:current,isCurrent:()=>current()!==null});
}
