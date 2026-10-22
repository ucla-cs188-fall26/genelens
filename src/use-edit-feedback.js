import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {canonicalInput} from '../shared/analysis-run.js';
import {undoSource} from '../shared/retained-undo.js';

/** One latest explanation, not a submission journal. Authority is committed in
 * layout; status ACKs cannot replace a newer operation or a retired owner. */
export function useEditFeedback({owner,readContext}){
 const committed=useRef(null),[state,setState]=useState(null);
 const slot=useMemo(()=>({retired:true,latest:null}),[owner]);
 useLayoutEffect(()=>{committed.current={slot,readContext};});
 useLayoutEffect(()=>{slot.retired=false;return()=>{slot.retired=true;slot.latest=null;if(committed.current?.slot===slot)committed.current=null;};},[slot]);
 const commands=useMemo(()=>{
  const read=()=>{
   if(slot.retired||committed.current?.slot!==slot)return null;
   const context=committed.current.readContext();
   return context&&typeof context.workspaceId==='string'&&context.workspaceId&&typeof context.userId==='string'&&context.userId&&context.workspace?.id===context.workspaceId&&context.isLive===true&&context.canEdit===true?context:null;
  };
  return {
   publish(descriptor){
    const context=read();
    if(!context||descriptor?.schema!=='biolens-edit-descriptor/1'||descriptor.actorId!==context.userId||descriptor.workspaceId!==context.workspaceId||canonicalInput(descriptor.source)!==canonicalInput(undoSource(context.workspace.state)))return false;
    if(descriptor.persistence.state!=='local-change'&&slot.latest?.operationId!==descriptor.operationId)return false;
    slot.latest=descriptor;setState({slot,descriptor});return true;
   },
   dismiss(operationId){if(!read()||slot.latest?.operationId!==operationId)return false;slot.latest=null;setState({slot,descriptor:null});return true;},
   readEvidence(identity){const context=read();return context&&identity?.workspaceId===context.workspaceId&&identity.userId===context.userId?context.workspace:null;},
  };
 },[slot]);
 return {...commands,descriptor:state?.slot===slot?state.descriptor:null};
}
