import {useInsertionEffect,useMemo,useRef} from 'react';
import {overlaySettingsSnapshot,overlayReceiptEpoch,currentOverlayTarget,bindOverlaySettingsHandles} from '../shared/overlay-settings.js';

/** App-owned saved metadata, not a child DOM publisher or scientific store. */
export function useOverlaySettingsCatalog({owner,workspaceId,documentState,work,historyIndex,readCurrent,isCurrent}){
 const snapshot=useMemo(()=>overlaySettingsSnapshot(workspaceId,documentState),[workspaceId,documentState?.tracks,documentState?.overlays]);
 const epoch=useMemo(()=>overlayReceiptEpoch(work,historyIndex),[work?.events,work?.revision,historyIndex]);
 const incarnation=useMemo(()=>({}),[owner,workspaceId,historyIndex,work?.initial,snapshot.membershipKey,epoch]),authority=useRef(null),lifetime=useRef(null);
 useInsertionEffect(()=>{authority.current={incarnation,readCurrent,isCurrent,documentState};});
 useInsertionEffect(()=>{lifetime.current=incarnation;return()=>{if(lifetime.current===incarnation)lifetime.current=null;};},[incarnation]);
 const catalog=useMemo(()=>{
  const revision=work?.revision,initial=work?.initial,prefix=Number.isInteger(revision)&&revision>=0&&Array.isArray(work?.events)&&work.events.length>=revision?Array.from({length:revision},(_,index)=>work.events[index]?.id):null;
  const validPrefix=prefix!==null&&prefix.every(id=>typeof id==='string'&&id.length>0);
  const record={workspaceId,state:documentState};record.rows=bindOverlaySettingsHandles(record,snapshot);
  record.isCurrent=()=>{
   try{
    const current=authority.current;if(!validPrefix||epoch===null||!owner||typeof owner!=='object'||lifetime.current!==incarnation||current?.incarnation!==incarnation||current.isCurrent?.()!==true)return false;
    const read=current.readCurrent?.(),latest=read?.work;if(read?.historyIndex!==historyIndex||latest?.id!==workspaceId||latest.initial!==initial||!Number.isInteger(latest.revision)||latest.revision<revision||!Array.isArray(latest.events)||latest.events.length<latest.revision||!prefix.every((id,index)=>latest.events[index]?.id===id)||overlayReceiptEpoch(latest,historyIndex)!==epoch)return false;
    const source=historyIndex===null?latest.state:current.documentState;
    return overlaySettingsSnapshot(workspaceId,source).membershipKey===snapshot.membershipKey;
   }catch{return false;}
  };
  record.readTarget=id=>currentOverlayTarget(id,record);
  return Object.freeze(record);
 },[incarnation]);
 return {catalog};
}
