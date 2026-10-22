import {useLayoutEffect,useMemo,useRef} from 'react';
import {currentTranscriptModel,currentTranscriptPart} from '../shared/transcript-context.js';
import {transcriptSourceIdentity} from '../shared/transcript-display.js';

export function useTranscriptAuthority({models,scope,canInspect,onSelect}){
 const token=useMemo(()=>({}),[models,scope]),committed=useRef(null),delivery=useRef(null);
 useLayoutEffect(()=>{committed.current=token;delivery.current={canInspect,onSelect};return()=>{if(committed.current===token){committed.current=null;delivery.current=null;}};},[token,canInspect,onSelect]);
 // Delivery can change without retiring the current source owner. Keep the
 // chooser callback identity for that owner; use only latest committed delivery.
 return useMemo(()=>{
  const owns=()=>committed.current===token&&(!delivery.current?.canInspect||delivery.current.canInspect());
  function model(record,options={}){if(!owns())return false;const original=currentTranscriptModel(models,record);if(!original||transcriptSourceIdentity(original)!==transcriptSourceIdentity(record)||original.start!==record.start||original.end!==record.end)return false;return delivery.current.onSelect?.(original,{zoom:options.zoom===true});}
  function part(record,options={}){if(!owns())return false;const original=currentTranscriptPart(models,record);return original?delivery.current.onSelect?.(original,{zoom:options.zoom===true}):false;}
  return {token,owns,model,part};
 },[token,models]);
}
