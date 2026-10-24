import {useInsertionEffect,useLayoutEffect,useMemo,useRef} from 'react';

// Denial only. Reads existing physical/action/resource authorities; owns no DOM
// listeners, scientific work, permissions or retained biological payloads.
export function useSpeculationPressure({foregroundDemand,structureDemand,interactionBarriers,actionStatus,busy=false,navigationPending=false,draftPending=false}){
 const readInteraction=interactionBarriers?.readCurrent,subscribeInteraction=interactionBarriers?.subscribe,committed=useRef(null);
 const token=useMemo(()=>({}),[foregroundDemand,structureDemand,readInteraction,subscribeInteraction,actionStatus]);
 useInsertionEffect(()=>{const value={token,busy:!!busy,navigationPending:!!navigationPending,draftPending:!!draftPending};committed.current=value;return()=>{if(committed.current===value)committed.current=null;};},[token,!!busy,!!navigationPending,!!draftPending]);
 const runtime=useMemo(()=>{
  let active=false,broken=false,epoch=0,lastPublished=true,snapshot=Object.freeze({blocked:true,epoch});const listeners=new Set();
  const observe=listener=>{try{Promise.resolve(listener()).catch(()=>{});}catch{}};
  function blocked(){
   try{
    const owner=committed.current;if(!active||broken||owner?.token!==token||owner.busy||owner.navigationPending||owner.draftPending)return true;
    const flags=readInteraction(),actions=actionStatus.getSnapshot();
    return foregroundDemand.getSnapshot().blocked!==false||structureDemand!==undefined&&structureDemand.getSnapshot().blocked!==false||flags.inputActive!==false||flags.gestureActive!==false||flags.composing!==false||!Number.isSafeInteger(actions.pending)||actions.pending!==0;
   }catch{return true;}
  }
  function getSnapshot(){const value=blocked();if(value!==snapshot.blocked)snapshot=Object.freeze({blocked:value,epoch:epoch=Math.min(Number.MAX_SAFE_INTEGER,epoch+1)});return snapshot;}
  function publish(){const value=getSnapshot();if(value.blocked===lastPublished)return;lastPublished=value.blocked;for(const listener of [...listeners])observe(listener);}
  const channel=Object.freeze({getSnapshot,subscribe(listener){if(typeof listener!=='function')throw TypeError('Pressure listener required.');if(committed.current?.token===token)listeners.add(listener);observe(listener);return()=>listeners.delete(listener);}});
  return {channel,publish,connect(){
   active=true;const releases=[];
   try{for(const subscribe of [listener=>foregroundDemand.subscribe(listener),...(structureDemand===undefined?[]:[listener=>structureDemand.subscribe(listener)]),subscribeInteraction,listener=>actionStatus.subscribe(listener)]){const release=subscribe(publish);if(typeof release!=='function')throw TypeError('Pressure subscription cleanup required.');releases.push(release);}}
   catch{broken=true;}
   publish();return()=>{active=false;for(const release of releases){try{release();}catch{}}publish();listeners.clear();};
  }};
 },[token]);
 useLayoutEffect(()=>runtime.connect(),[runtime]);
 // Scalar commit can be read synchronously before this notification effect.
 useLayoutEffect(()=>runtime.publish());
 return runtime.channel;
}
