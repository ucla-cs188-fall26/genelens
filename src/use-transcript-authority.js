import {useLayoutEffect,useMemo,useRef} from 'react';
import {currentTranscriptModel,currentTranscriptPart} from '../shared/transcript-context.js';
import {transcriptSourceIdentity} from '../shared/transcript-display.js';
import {automaticGateCurrent} from '../shared/automatic-scene-gate.js';

export function useTranscriptAuthority({models,scope,canInspect,onSelect,projectionGateFor,preparation}){
 const preparedOwner=preparation?.token??preparation;
 const token=useMemo(()=>({}),[models,scope,projectionGateFor,preparedOwner]),committed=useRef(null),delivery=useRef(null);
 useLayoutEffect(()=>{committed.current=token;delivery.current={canInspect,onSelect};return()=>{if(committed.current===token){committed.current=null;delivery.current=null;}};},[token,canInspect,onSelect]);
 // Delivery can change without retiring the current source owner. Keep the
 // chooser callback identity for that owner; use only latest committed delivery.
 return useMemo(()=>{
  // Keep the original prepared read for this exact private intent. Count-only
  // publications may change snapshot identity, never its captured authority.
  const owns=()=>{const captured=delivery.current;return committed.current===token&&(!captured?.canInspect||captured.canInspect())&&committed.current===token&&delivery.current===captured;};
  const resolveModel=record=>preparation===undefined?currentTranscriptModel(models,record):preparation?.currentModel?.(record)||null;
  function model(record,options={}){if(!owns())return false;const original=resolveModel(record);if(!original||!automaticGateCurrent(projectionGateFor?.(original))||transcriptSourceIdentity(original)!==transcriptSourceIdentity(record)||original.start!==record.start||original.end!==record.end||!owns())return false;return delivery.current.onSelect?.(original,{zoom:options.zoom===true});}
  function part(record,options={}){if(!owns())return false;const model=resolveModel(record);if(!model||!automaticGateCurrent(projectionGateFor?.(model)))return false;const original=preparation===undefined?currentTranscriptPart(models,record):preparation?.currentPart?.(record);return original&&owns()?delivery.current.onSelect?.(original,{zoom:options.zoom===true}):false;}
  return {token,owns,model,part};
 },[token,models,projectionGateFor]);
}
