import React,{createContext,useContext,useInsertionEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {GENOME_INPUT_SURFACE_SELECTOR,genomeWheelOwnedByControl} from '../shared/genome-input-ownership.js';
import {KEYBOARD_CONTROL_SELECTOR} from '../shared/keyboard-ownership.js';
import {workspaceFieldStore as actors} from './workspace-field-owner.js';
import {createWheelGestureSession,normalizeNavigationPreferences,navigationPreferenceWarning,NAVIGATION_PROFILES,NAVIGATION_DIRECTIONS} from '../shared/navigation-wheel.js';
import {readNavigationPreferenceRecord,patchNavigationPreferenceText} from '../shared/navigation-preference-record.js';
const fallback=Object.freeze({profile:'mouse',direction:'system',available:false,current:()=>false,owner:null,actorOwner:null,actorCurrent:()=>false,scopeCurrent:()=>false,session:null,setProfile:()=>false,setDirection:()=>false,message:'Verified navigation preferences are not available yet.'});
export const NavigationViewAdmissionContext=createContext(null);
export const NavigationPreferencesContext=createContext(fallback);
export const useNavigationPreferencesContext=()=>useContext(NavigationPreferencesContext);
/** Actor-local device choices; no document/scientific view or layout record. */
export function useNavigationPreferences(actorId,{storage}={}){
 const epoch=useSyncExternalStore(actors.subscribeActor,actors.actorVersion,actors.actorVersion),[saved,setSaved]=useState(null),committed=useRef(null),intent=useRef(null),nativeOwners=useRef(new WeakMap());
 const actorOwner=useMemo(()=>({}),[actorId,epoch]),actor=typeof actorId==='string'&&actorId.length>0?actorId:null,session=useMemo(()=>createWheelGestureSession(),[]);
 const active=saved?.actor===actor&&saved?.epoch===epoch?saved:null,capture=useMemo(()=>({actor,epoch,record:active}),[actor,epoch,active]);
 useInsertionEffect(()=>{committed.current=capture;return()=>{if(committed.current===capture)committed.current=null;};},[capture]);
 const admitted=()=>!!actor&&actors.actorAvailable(actor)&&actors.actorVersion()===epoch;
 useLayoutEffect(()=>{
  session.retire();if(!admitted()){intent.current=null;setSaved(null);return;}
  let record=readNavigationPreferenceRecord(),message=null;
  try{const target=storage??globalThis.localStorage;if(typeof target?.getItem!=='function')throw Error('Storage unavailable.');const text=target.getItem('biolens:navigation:'+encodeURIComponent(actor));if(text!==null){try{record=readNavigationPreferenceRecord(text);}catch{record={text,known:{},explicit:{},malformed:true};message='The saved navigation record is unreadable. Session choices do not replace it; export the original before deliberately replacing it.';}}}catch{message='Navigation preferences could not be read. Current-session choices remain available.';}
  if(!admitted()||committed.current?.actor!==actor||committed.current?.epoch!==epoch)return;
  const next={...record,actor,epoch,message,receipt:{}};intent.current=next;setSaved(next);return()=>session.retire();
 },[actor,epoch,storage,session]);
 const current=()=>!!active&&admitted()&&committed.current===capture&&intent.current===active;
 function change(patch,{replaceUnreadable=false}={}){
  if(!current())return false;for(const[key,value]of Object.entries(patch)){const rows=key==='profile'?NAVIGATION_PROFILES:key==='direction'?NAVIGATION_DIRECTIONS:null;if(!rows?.some(([id])=>id===value))return false;}
  const next={...active,known:{...active.known,...patch},explicit:{...active.explicit,...patch},message:null,receipt:{}};intent.current=next;
  if(active.malformed&&!replaceUnreadable){next.message='Session choices changed. The unreadable saved navigation record is retained.';session.retire();setSaved(next);return true;}
  try{if(!admitted()||committed.current!==capture)return false;const target=storage??globalThis.localStorage;if(typeof target?.setItem!=='function')throw Error('Storage unavailable.');const text=patchNavigationPreferenceText(replaceUnreadable?'{}':active.text,next.explicit);target.setItem('biolens:navigation:'+encodeURIComponent(actor),text);next.text=text;next.explicit={};next.malformed=false;}catch{next.message='Navigation preferences could not be saved. This session uses the displayed choices; the original stored record is retained.';}
  if(!admitted()||committed.current!==capture)return false;session.retire();setSaved(next);return true;
 }
 function noteNative(event,root){
  if(!current()||!root)return;const native=event.nativeEvent||event,target=native.target;if(!target||!root.contains?.(target))return;
  const prefs=normalizeNavigationPreferences(active.known),genomic=target.tagName==='CANVAS'||!!target.closest?.('.track-scroll svg,.atlas-chromosome-label')||!!target.closest?.('[data-scene-html-portal]')&&!genomeWheelOwnedByControl(native),browser=native.metaKey||native.altKey||native.ctrlKey&&prefs.profile==='mouse',lanes=native.shiftKey&&!!target.closest?.('.track-scroll');if(genomic&&!browser&&!lanes)return;
  const node=target.closest?.(GENOME_INPUT_SURFACE_SELECTOR+','+KEYBOARD_CONTROL_SELECTOR+',[data-ordinary-surface],.track-scroll')||target;if(!root.contains(node))return;
  let owner=nativeOwners.current.get(node);if(!owner){owner={};nativeOwners.current.set(node,owner);}session.noteNative(native,{...prefs,owner:active.receipt},owner);
 }
 const preferences=normalizeNavigationPreferences(active?.known);
 return useMemo(()=>({...preferences,available:!!active&&admitted(),noteNative,actorOwner,actorCurrent:()=>admitted()&&committed.current?.actor===actor&&committed.current?.epoch===epoch,scopeCurrent:()=>actors.actorVersion()===epoch&&committed.current?.actor===actor&&committed.current?.epoch===epoch,owner:active?.receipt??null,current,session,setProfile:value=>change({profile:value}),setDirection:value=>change({direction:value}),useDisplayed:()=>change(preferences),replaceUnreadable:()=>change(preferences,{replaceUnreadable:true}),readOriginal:()=>current()?active.text:null,malformed:active?.malformed===true,unsupported:!!navigationPreferenceWarning(active?.known),message:active?.message??navigationPreferenceWarning(active?.known)??(active?null:fallback.message)}),[preferences.profile,preferences.direction,active,capture,session,actor,epoch,actorOwner]);
}
