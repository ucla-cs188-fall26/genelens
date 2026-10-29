import React, {createContext, useContext, useId, useLayoutEffect, useState, useSyncExternalStore} from 'react';
import {Html as DreiHtml} from '@react-three/drei';
import {PresentationBudgetContext} from './presentation-budget-context.js';

// One shared pair of context identities for the scene assembly and every
// renderer family. This module must not import the scene or its renderers.
export {PresentationBudgetContext};
export const HtmlPortalContext=createContext(null);

export function Html({style,portal:explicitPortal,...props}){
  const portal=useContext(HtmlPortalContext);
  return <DreiHtml zIndexRange={[8,0]} {...props} portal={explicitPortal??portal} style={{pointerEvents:"auto",...style,fontSize:Math.max(12,typeof style?.fontSize==="number"?style.fontSize:12)}}/>;
}

const InformationContext=createContext(null);
function informationStore(){
 const entries=new Map(),listeners=new Set();let snapshot=[];
 const publish=()=>{snapshot=[...entries.values()];for(const listener of listeners)listener();};
 return {subscribe:listener=>{listeners.add(listener);return()=>listeners.delete(listener);},snapshot:()=>snapshot,
  set(id,entry){entries.set(id,entry);publish();},remove(id){if(entries.delete(id))publish();}};
}
function InformationPanel({store}){
 const entries=useSyncExternalStore(store.subscribe,store.snapshot,store.snapshot);
 if(!entries.length)return null;
 return <details className="scene-view-information" data-genome-input-owner aria-label="3D view information" onPointerDown={event=>event.stopPropagation()} onWheel={event=>event.stopPropagation()}>
  <summary><span aria-hidden="true">ⓘ</span> View information <span className="scene-view-information-count">{entries.length}</span></summary>
  <div className="scene-view-information-body">{entries.map(entry=><section key={entry.id}><h3>{entry.title}</h3><div>{entry.children}</div></section>)}</div>
 </details>;
}
// Status prose belongs to viewport chrome. It must never track a world-space
// position as the camera and genomic level change. Feature labels stay in 3D.
export function SceneViewInformationProvider({children}){
 const [store]=useState(informationStore);
 return <InformationContext.Provider value={store}>{children}<InformationPanel store={store}/></InformationContext.Provider>;
}
export function SceneViewInformation({title,children}){
 const store=useContext(InformationContext),id=useId();
 useLayoutEffect(()=>{store?.set(id,{id,title,children});return()=>store?.remove(id);},[store,id,title,children]);
 return null;
}
