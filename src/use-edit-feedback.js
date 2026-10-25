import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {canonicalInput} from '../shared/analysis-run.js';
import {undoSource} from '../shared/retained-undo.js';

/** One latest explanation, not a submission journal. Authority is committed in
 * layout; status ACKs cannot replace a newer operation or a retired owner. */
const body=descriptor=>({...descriptor,persistence:{state:'local-change'}});
const sameBody=(a,b)=>!!a&&!!b&&canonicalInput(body(a))===canonicalInput(body(b));
const sourceMatches=(descriptor,context)=>!!descriptor&&!!context&&descriptor.actorId===context.userId&&descriptor.workspaceId===context.workspaceId&&canonicalInput(descriptor.source)===canonicalInput(undoSource(context.workspace.state));
const validContext=context=>context&&typeof context.workspaceId==='string'&&context.workspaceId&&typeof context.userId==='string'&&context.userId&&context.workspace?.id===context.workspaceId&&context.isLive===true&&context.canEdit===true;

export function useEditFeedback({owner,readContext,acceptDraft}){
 const committed=useRef(null),[state,setState]=useState(null);
 const slot=useMemo(()=>({retired:true,latest:null,pair:null}),[owner]);
 useLayoutEffect(()=>{committed.current={slot,readContext,acceptDraft};});
 useLayoutEffect(()=>{slot.retired=false;return()=>{slot.retired=true;slot.latest=null;slot.pair=null;if(committed.current?.slot===slot)committed.current=null;};},[slot]);
 const commands=useMemo(()=>{
  const read=()=>{
   if(slot.retired||committed.current?.slot!==slot)return null;
   const context=committed.current.readContext();
   return validContext(context)?context:null;
  };
  const publishState=()=>setState({slot,descriptor:slot.latest,pair:slot.pair});
  return {
   publish(descriptor){
    const context=read();
    if(!context||descriptor?.schema!=='biolens-edit-descriptor/1'||descriptor.actorId!==context.userId||descriptor.workspaceId!==context.workspaceId||canonicalInput(descriptor.source)!==canonicalInput(undoSource(context.workspace.state)))return false;
    if(descriptor.persistence.state!=='local-change'&&(!sameBody(slot.latest,descriptor)||slot.latest?.operationId!==descriptor.operationId))return false;
    if(!sameBody(slot.latest,descriptor))slot.pair=null;
    slot.latest=descriptor;publishState();return true;
   },
   dismiss(operationId){if(!read()||slot.latest?.operationId!==operationId)return false;slot.latest=null;slot.pair=null;publishState();return true;},
   markNotIssued(originalDescriptor){
    const captured=committed.current,latest=slot.latest;
    const current=()=>!slot.retired&&committed.current===captured&&captured?.slot===slot&&slot.latest===latest;
    if(!current()||latest?.persistence?.state!=='saving'||latest.operationId!==originalDescriptor?.operationId)return false;
    try{
     if(!sameBody(latest,originalDescriptor)||!current())return false;
     // Cleanup of this exact existing local explanation needs no replacement
     // actor/source eligibility grant. It never issues or acknowledges work.
     const descriptor=Object.freeze({...latest,persistence:Object.freeze({state:'local-change',reason:'This edit was not sent. Your local draft is retained.'})});
     if(!current())return false;
     slot.latest=descriptor;publishState();return true;
    }catch{return false;}
   },
   acceptDraft(draft){
    const context=read(),delegate=committed.current?.acceptDraft;
    if(!context||typeof delegate!=='function'||slot.latest&&!sourceMatches(slot.latest,context))return false;
    // Keep the original acceptance/invalidation path authoritative. Missing
    // feedback cannot turn an otherwise accepted edit into a rejected edit.
    const accepted=delegate(draft);
    if(accepted!==true)return false;
    if(!read())return true;
    slot.pair=draft&&sourceMatches(slot.latest,context)&&draft.operationId===slot.latest.operationId
      &&draft.owner===context.workspaceId&&sameBody(draft.editDescriptor,slot.latest)
      ?{draft,descriptor:slot.latest}:null;
    publishState();return true;
   },
   readEvidence(identity){const context=read();return context&&identity?.workspaceId===context.workspaceId&&identity.userId===context.userId?context.workspace:null;},
  };
 },[slot]);
 const currentContext=readContext();
 const visible=state?.slot===slot&&state.pair&&validContext(currentContext)
   &&sourceMatches(state.descriptor,currentContext)&&sameBody(state.pair.descriptor,state.descriptor);
 const intendedEdit=visible?{descriptor:state.descriptor,draft:state.pair.draft,
  context:{workspaceId:currentContext.workspaceId,actorId:currentContext.userId,verified:true,historyIndex:null,source:undoSource(currentContext.workspace.state)}}:null;
 return {...commands,descriptor:state?.slot===slot?state.descriptor:null,intendedEdit};
}
