import {useLayoutEffect,useMemo,useRef} from 'react';
import {revealNativeOffset} from '../shared/native-offset-reveal.js';

export function nativeViewportOffset({center,start,length,strand}){
  if(!Number.isFinite(center)||!Number.isSafeInteger(start)||!Number.isSafeInteger(length)
    ||length<0||!['+','-'].includes(strand))return null;
  const canonical=Math.max(0,Math.min(length,center-start));
  return Math.floor(strand==='-'?length-canonical:canonical);
}
const events=['focus','pointerdown','keydown','beforeinput','compositionstart','wheel'];
function cancelActive(slot){
  const active=slot.active;if(!active)return;
  slot.active=null;active.controller.abort();active.detach();
}

/** Idle camera reveal only. The editor remains the selection/input authority. */
export function useNativeEditorViewport({owner,inputRef,target,enabled,value,obstructed=false,waitUntilReady,readCurrent,reveal=revealNativeOffset,onResult}){
  const committed=useRef(null);
  const slot=useMemo(()=>({retired:true,active:null,consumed:null}),[owner]);
  useLayoutEffect(()=>{committed.current={slot,inputRef,target,enabled,value,obstructed,waitUntilReady,readCurrent,reveal,onResult};});
  useLayoutEffect(()=>{
    slot.retired=false;
    return()=>{slot.retired=true;cancelActive(slot);slot.consumed=null;if(committed.current?.slot===slot)committed.current=null;};
  },[slot]);
  const commands=useMemo(()=>({cancel(){if(!slot.retired&&committed.current?.slot===slot)cancelActive(slot);}}),[slot]);
  useLayoutEffect(()=>{
    const config=committed.current,node=config?.inputRef.current;
    const admitted=()=>{
      try{return !slot.retired&&committed.current?.slot===slot&&committed.current.enabled===true&&!committed.current.obstructed
        &&committed.current.inputRef.current===node&&node?.isConnected&&node.value===committed.current.value
        &&committed.current.target===target&&committed.current.readCurrent()===true;}
      catch{return false;}
    };
    if(config?.slot===slot&&config.obstructed){
      // A modal is temporary presentation obstruction, not native user intent.
      // Don't query obscured geometry or consume a changed camera target.
      const consumed=slot.consumed;
      if(slot.active||consumed&&(consumed.node!==node||consumed.value!==value||consumed.target!==target))slot.consumed=null;
      cancelActive(slot);return;
    }
    if(!config||config.slot!==slot||!admitted()||!Number.isSafeInteger(target)||target<0||target>value.length){cancelActive(slot);return;}
    if(slot.consumed?.node===node&&slot.consumed.value===value&&slot.consumed.target===target)return;
    cancelActive(slot);
    slot.consumed={node,value,target};
    const controller=new AbortController();
    const cancel=()=>{if(slot.active===active)cancelActive(slot);};
    const detach=()=>{for(const event of events)node.removeEventListener(event,cancel,true);};
    const active={controller,detach};slot.active=active;
    for(const event of events)node.addEventListener(event,cancel,{capture:true,passive:true});
    const current=()=>slot.active===active&&!controller.signal.aborted&&admitted();
    let result;
    try{
      const ready=config.waitUntilReady?.({signal:controller.signal});
      const start=()=>current()?config.reveal(node,target,{signal:controller.signal,isCurrent:current}):undefined;
      result=ready?Promise.resolve(ready).then(start):start();
    }
    catch{cancelActive(slot);return;}
    Promise.resolve(result).then(outcome=>{
      if(current()){
        try{committed.current.onResult?.(outcome);}catch{/* Observer cannot restart or take ownership of native work. */}
      }
    },()=>{}).finally(()=>{
      detach();if(slot.active===active)slot.active=null;
    });
  });
  return commands;
}
