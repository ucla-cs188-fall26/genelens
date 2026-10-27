import {useLayoutEffect,useMemo,useRef} from 'react';
import {currentTranscriptModel,currentTranscriptPart} from '../shared/transcript-context.js';
import {transcriptSourceIdentity} from '../shared/transcript-display.js';
import {automaticGateCurrent} from '../shared/automatic-scene-gate.js';

// Explicit native-test opt-in, bounded booleans only: no identities, coordinates,
// source labels, DNA, records, callback objects, or error payloads are retained.
function trace(action,stage,accepted,flags={}){
 try{const diagnostic=globalThis.window?.__BIOLENS_TRANSCRIPT_AUTHORITY_DIAGNOSTIC__;if(diagnostic?.enabled!==true)return;if(!Array.isArray(diagnostic.events))diagnostic.events=[];if(diagnostic.events.length>=64){diagnostic.events.shift();diagnostic.truncated=(Number.isSafeInteger(diagnostic.truncated)?diagnostic.truncated:0)+1;}diagnostic.events.push({action,stage,accepted:accepted===true,...flags});}catch{}
}

export function useTranscriptAuthority({models,scope,canInspect,onSelect,projectionGateFor,preparation}){
 const preparedOwner=preparation?.token??preparation;
 const token=useMemo(()=>({}),[models,scope,projectionGateFor,preparedOwner]),committed=useRef(null),delivery=useRef(null);
 useLayoutEffect(()=>{committed.current=token;delivery.current={canInspect,onSelect};return()=>{if(committed.current===token){committed.current=null;delivery.current=null;}};},[token,canInspect,onSelect]);
 // Delivery can change without retiring the current source owner. Keep the
 // chooser callback identity for that owner; use only latest committed delivery.
 return useMemo(()=>{
  // Keep the original prepared read for this exact private intent. Count-only
  // publications may change snapshot identity, never its captured authority.
  const owns=(action,stage)=>{const captured=delivery.current,before=committed.current===token;let checked=false,allowed=false;const current=before&&(!captured?.canInspect||(checked=true,allowed=captured.canInspect()))&&committed.current===token&&delivery.current===captured;if(action)trace(action,stage,current,{committedBefore:before,committedAfter:committed.current===token,deliveryPresent:!!captured,deliverySame:delivery.current===captured,permissionChecked:checked,permissionAllowed:checked?!!allowed:null});return current;};
  const resolveModel=record=>preparation===undefined?currentTranscriptModel(models,record):preparation?.currentModel?.(record)||null;
  function deliver(action,original,options){const captured=delivery.current,handlerPresent=typeof captured.onSelect==='function',result=captured.onSelect?.(original,{zoom:options.zoom===true});trace(action,'delivery',true,{handlerPresent,returnedFalse:result===false});return result;}
  function model(record,options={}){
   if(!owns('model','owner-before'))return false;const original=resolveModel(record);trace('model','model',!!original);if(!original)return false;
   const projection=automaticGateCurrent(projectionGateFor?.(original));trace('model','projection',projection);if(!projection)return false;
   const identity=transcriptSourceIdentity(original)===transcriptSourceIdentity(record);trace('model','identity',identity);if(!identity)return false;
   const coordinates=original.start===record.start&&original.end===record.end;trace('model','coordinates',coordinates);if(!coordinates||!owns('model','owner-after'))return false;return deliver('model',original,options);
  }
  function part(record,options={}){
   if(!owns('part','owner-before'))return false;const model=resolveModel(record);trace('part','model',!!model);if(!model)return false;
   const projection=automaticGateCurrent(projectionGateFor?.(model));trace('part','projection',projection);if(!projection)return false;
   const original=preparation===undefined?currentTranscriptPart(models,record):preparation?.currentPart?.(record);trace('part','part',!!original);return original&&owns('part','owner-after')?deliver('part',original,options):false;
  }
  return {token,owns,model,part};
 },[token,models,projectionGateFor]);
}
