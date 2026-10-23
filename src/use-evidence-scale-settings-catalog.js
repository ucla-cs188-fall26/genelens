import {useInsertionEffect,useMemo,useRef} from 'react';
import {evidenceScaleSettingsSnapshot,prepareEvidenceScaleSettings} from '../shared/evidence-scale-settings.js';

/** Read-only evidence presentation membership, independent of overlay claims. */
export function useEvidenceScaleSettingsCatalog({owner,workspaceId,tracks,readOnly,readCurrent,isCurrent,authorityEpoch}){
 const snapshot=useMemo(()=>evidenceScaleSettingsSnapshot(tracks),[tracks]);
 const presentationOwner=useMemo(()=>({}),[owner,workspaceId,readOnly]);
 const incarnation=useMemo(()=>({}),[owner,workspaceId,readOnly,snapshot.membershipKey,authorityEpoch]),authority=useRef(null),lifetime=useRef(null);
 useInsertionEffect(()=>{authority.current={incarnation,readCurrent,isCurrent};});
 useInsertionEffect(()=>{lifetime.current=incarnation;return()=>{if(lifetime.current===incarnation)lifetime.current=null;};},[incarnation]);
 const catalog=useMemo(()=>{
  const record={workspaceId,tracks,readOnly:readOnly===true};
  const current=()=>{const live=authority.current;if(!owner||typeof owner!=='object'||lifetime.current!==incarnation||live?.incarnation!==incarnation||live.isCurrent?.()!==true)return null;return live.readCurrent?.();};
  record.isCurrent=()=>{try{const live=current();return !!live&&(authorityEpoch===undefined||authorityEpoch!==null&&Object.is(live.authorityEpoch,authorityEpoch))&&typeof readOnly==='boolean'&&typeof live.readOnly==='boolean'&&live.workspaceId===workspaceId&&live.readOnly===readOnly&&evidenceScaleSettingsSnapshot(live.tracks).membershipKey===snapshot.membershipKey;}catch{return false;}};
  record.readTracks=()=>current()?.tracks;record.rows=prepareEvidenceScaleSettings(record,presentationOwner);return Object.freeze(record);
 },[incarnation]);
 return {catalog};
}
