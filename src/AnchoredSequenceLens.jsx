import {useCallback,useSyncExternalStore,useLayoutEffect,useRef,useState} from 'react';
import {lensAnchorStyle} from '../shared/lens-anchor-store.js';
import WindowResize from './PersistedWindowResize.jsx';

export default function AnchoredSequenceLens({store,scope,sceneRef,children}){
 const snapshot=useCallback(()=>store.snapshot(scope),[store,scope]);
 const anchor=useSyncExternalStore(store.subscribe,snapshot,snapshot);
 const panel=useRef(null),[dimensions,setDimensions]=useState(null);
 useLayoutEffect(()=>{
  const scene=sceneRef.current,node=panel.current;if(!scene||!node)return;
  const measure=()=>{const box=node.getBoundingClientRect(),next={width:box.width,height:box.height,sceneWidth:scene.clientWidth,sceneHeight:scene.clientHeight,mobile:window.innerWidth<=760};setDimensions(previous=>previous&&Object.keys(next).every(key=>next[key]===previous[key])?previous:next);};
  measure();if(typeof ResizeObserver==='undefined')return;
  const observer=new ResizeObserver(measure);observer.observe(node);observer.observe(scene);return()=>observer.disconnect();
 },[sceneRef]);
 return <section ref={panel} className="scene-sequence-lens" aria-label="Local sequence lens" style={lensAnchorStyle(anchor,dimensions?.sceneWidth??sceneRef.current?.clientWidth,dimensions?.sceneHeight??sceneRef.current?.clientHeight,dimensions)}><WindowResize label="sequence lens" minWidth={280} minHeight={120} horizontalAnchor="adaptive" verticalAnchor={(dimensions?.mobile??globalThis.window?.innerWidth<=760)?'bottom':'adaptive'} anchoredBottom={dimensions?.mobile??globalThis.window?.innerWidth<=760}/>{children}</section>;
}
