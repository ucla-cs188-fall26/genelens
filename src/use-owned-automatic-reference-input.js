import {useEffect,useLayoutEffect,useState} from 'react';
import {prepareOwnedAutomaticReferenceInput} from './owned-automatic-reference-input.js';

// The hook retains only opaque input identities while admission is pending.
// Its caller rereads original settings/range/models in the subsequent render.
export function useOwnedAutomaticReferenceInput(intake){
 const [prepared,setPrepared]=useState(null);
 const family=intake?.family,scope=intake?.scope,workspaceId=intake?.workspaceId,root=intake?.root,owner=intake?.owner,readWorkspace=intake?.readWorkspace,readDisplay=intake?.readDisplay,displayFrameKey=intake?.displayFrameKey;
 const exact=!!intake&&prepared?.family===family&&prepared.scope===scope&&prepared.workspaceId===workspaceId&&prepared.root===root&&prepared.owner===owner;
 const input=exact&&prepared.input?.isCurrent()?prepared.input:null;
 // A pending cache reader may lose a Native head while preparing its display.
 // Retry on the actual frame's data-free key, but never invalidate an already
 // published P input merely because a neutral VIEW produced another key.
 const attemptFrameKey=input?prepared.displayFrameKey:displayFrameKey;
 useEffect(()=>{
  if(!intake||!family||!scope||!root||!workspaceId)return;
  const controller=new AbortController();let input=null,stopped=false,retire=null;
  prepareOwnedAutomaticReferenceInput({family,scope,workspaceId,root,readWorkspace,readDisplay,signal:controller.signal}).then(value=>{
   if(stopped||!value.isCurrent()){value.abandon();return;}
   input=value;retire=()=>{if(!stopped)setPrepared(previous=>previous?.input===value?{...previous,retired:true}:previous);};
   value.retirementSignal.addEventListener('abort',retire,{once:true});
   setPrepared({family,scope,workspaceId,root,owner,displayFrameKey:attemptFrameKey,input:value,error:null});value.completePublication();
  },error=>{if(!stopped&&error?.name!=='AbortError')setPrepared({family,scope,workspaceId,root,owner,displayFrameKey:attemptFrameKey,input:null,error});});
  return()=>{stopped=true;controller.abort();const held=input;input=null;if(retire)held?.retirementSignal.removeEventListener('abort',retire);retire=null;held?.abandon();};
 },[!!intake,family,scope,workspaceId,root,owner,readWorkspace,readDisplay,attemptFrameKey]);
 // Layout cleanup follows actual raw input replacement. The Worker owns its
 // separate preheld slot until queue/dispatched clear and private termination.
 useLayoutEffect(()=>{if(!input)return;const held=input.claim('app');return()=>held?.release();},[input]);
 return {input,error:exact?prepared.error:null,pending:!!intake&&!input};
}
