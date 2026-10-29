import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createRetainedUndoController} from './retained-undo-controller.js';
import * as journal from './recovery-journal.js';

/** No render-written authority: readers and controller admission become current
 * only in layout commit. Provider registration itself cannot issue requests. */
export function useRetainedWorkspaceUndo({lifetime,revision,readCanonical,sendUndo,sendOperation,releaseResponse,accept,onState,captureSelectionIntent,isSelectionIntentCurrent,restoreTarget}){
 const committed=useRef(null);
 const [targetState,setTargetState]=useState(null);
 const [controllerState,setControllerState]=useState(null);
 const slot=useMemo(()=>({controller:null,provider:null,retired:false}),[lifetime]);
 useLayoutEffect(()=>{committed.current={slot,readCanonical,sendUndo,sendOperation,accept,onState,captureSelectionIntent,isSelectionIntentCurrent,restoreTarget};});
 useLayoutEffect(()=>{
  slot.retired=false;
  const input=()=>committed.current?.slot===slot&&!slot.retired?committed.current:null;
  const controller=createRetainedUndoController({journal,
   // Physical response cleanup belongs to the original consumer even after retirement.
   releaseResponse,
   readCanonical:()=>input()?.readCanonical()||null,
   sendUndo:body=>{const current=input();if(!current)throw Error('Undo owner retired.');return current.sendUndo(body);},
   sendOperation:request=>{const current=input();if(!current)throw Error('Undo owner retired.');return current.sendOperation(request);},
   accept:response=>input()?.accept(response),onState:state=>{const owner=input();if(owner){setControllerState({slot,value:state});owner.onState(state);}},
   captureSelectionIntent:()=>input()?.captureSelectionIntent?.(),
   isSelectionIntentCurrent:token=>input()?.isSelectionIntentCurrent?.(token)===true,
   restoreTarget:target=>input()?.restoreTarget?.(target),
   onTargetState:value=>{if(input())setTargetState({slot,value});}});
  slot.controller=controller;
  controller.registerUndoTargetProvider(options=>options?.ownerOnly?{editorOwner:slot.provider?.owner}:slot.provider?{...slot.provider.read(options),editorOwner:slot.provider.owner}:null,slot);
  return()=>{slot.retired=true;controller.dispose();if(slot.controller===controller)slot.controller=null;if(committed.current?.slot===slot)committed.current=null;};
 },[slot]);
 useLayoutEffect(()=>{const controller=slot.controller;if(controller)void controller.reconcile().catch(error=>{if(!slot.retired)committed.current?.onState({status:'recovery-required',message:error.message});});},[slot,revision]);
 const commands=useMemo(()=>({
  request(redo=false){const result=slot.controller?.request(redo)||{status:'unavailable',message:'Undo is unavailable until the workspace is committed.'};if(slot.controller)void slot.controller.reconcile().catch(error=>{if(!slot.retired)committed.current?.onState({status:'recovery-required',message:error.message});});return result;},
  registerUndoTargetProvider(read,owner){if(slot.retired)return()=>{};const provider={read,owner};slot.provider=provider;return()=>{if(slot.provider===provider)slot.provider=null;};},
  readDispatchers:()=>slot.controller?.dispatchers,
 }),[slot]);
 return {...commands,status:controllerState?.slot===slot?controllerState.value:null,targetRecovery:targetState?.slot===slot?targetState.value:null};
}
