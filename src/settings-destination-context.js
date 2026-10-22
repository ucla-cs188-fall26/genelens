import React,{useCallback,useEffect,useRef} from 'react';
import {ScientificDestinationProvider,useScientificDestination,useScientificDestinationContext} from './scientific-destination-context.js';
import {settingsDestinationPanel} from '../shared/workspace-settings-destinations.js';
/** Wrap only the currently opened destination surface. No configuration writes. */
export function SettingsDestinationProvider(props){return React.createElement(ScientificDestinationProvider,{...props,destinationPanel:settingsDestinationPanel});}
export const useSettingsDestination=useScientificDestination;
export const useSettingsDestinationContext=useScientificDestinationContext;
/** Preserve the actual native child, handler, value and any existing group ref. */
export function SettingsControl({id,children,ready=true,unavailableReason='This control is unavailable in the current context.'}){
 const destination=useSettingsDestination(id,{ready}),child=React.Children.only(children),priorRef=child.props.ref;
 const ref=useCallback(node=>{
  destination.fieldRef.current=node;
  if(typeof priorRef==='function'){
   const cleanup=priorRef(node);
   if(typeof cleanup==='function')return()=>{if(destination.fieldRef.current===node)destination.fieldRef.current=null;cleanup();};
  }else if(priorRef)priorRef.current=node;
 },[destination.fieldRef,priorRef]);
 return React.createElement(React.Fragment,null,React.cloneElement(child,{ref,'data-settings-control':id}),child.props.disabled===true?React.createElement('span',{ref:destination.headingRef,tabIndex:-1,'data-settings-unavailable':id},unavailableReason):null);
}
/** Only explicit unavailable IDs may use a prerequisite; available leaf effects
 * never race a blanket parent-prefix fallback. No settings writes occur. */
export function SettingsUnavailableTargets({ids,available,controlRef,reason,ready=true}){
 const destination=useScientificDestinationContext(),reasonRef=useRef(null),id=destination?.id,requested=!available&&ids.includes(id);
 useEffect(()=>{if(requested)destination.controller.focus(destination.scope,id,controlRef?.current||reasonRef.current,null,{ready});},[destination,id,requested,controlRef,ready]);
 return requested?React.createElement('p',{ref:reasonRef,tabIndex:-1,role:'status','data-settings-prerequisite':id},reason):null;
}
/** Opening is private presentation only. The pending guard is non-consuming;
 * a child field must explicitly become ready before it can claim focus. */
export function useSettingsDisclosure({ids,open,onOpen}){
 const destination=useScientificDestinationContext(),prepared=useRef(null);
 useEffect(()=>{
  if(open||!destination||!ids.includes(destination.id)||prepared.current===destination.token||!destination.controller.pending(destination.scope,destination.id))return;
  prepared.current=destination.token;onOpen();
 },[destination,ids,open,onOpen]);
}
