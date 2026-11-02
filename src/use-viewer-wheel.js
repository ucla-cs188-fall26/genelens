import {useInsertionEffect,useLayoutEffect,useRef,useMemo} from 'react';
import {createViewerWheelController} from './viewer-wheel-controller.js';
import {genomeWheelOwnedByControl,GENOME_INPUT_SURFACE_SELECTOR} from '../shared/genome-input-ownership.js';
import {KEYBOARD_CONTROL_SELECTOR} from '../shared/keyboard-ownership.js';
function atlasLabelOwnsWheel(event,element){
 const label=event.target?.closest?.('.atlas-chromosome-label');
 if(!label||!element.contains(event.target)||!element.contains(label)||label.closest?.(GENOME_INPUT_SURFACE_SELECTOR))return false;
 const targets=[event.target,...(typeof event.composedPath==='function'?event.composedPath():[])];
 return !targets.some(target=>{if(target===element)return false;const surface=target?.closest?.(GENOME_INPUT_SURFACE_SELECTOR),control=target?.closest?.(KEYBOARD_CONTROL_SELECTOR);return !!surface||!!control&&control!==label;});
}
export function useViewerWheel({elementRef,context,ownsEvent}){
 const committed=useRef(null),controller=useRef(null),surface=useRef(null),previous=useRef(null);
 useInsertionEffect(()=>{const old=previous.current;if(old&&(old.owner!==context.owner||old.preference!==context.preferences?.owner||old.enabled!==context.enabled||old.blocked!==context.blocked))controller.current?.cancel();committed.current=previous.current={context,ownsEvent,owner:context.owner,preference:context.preferences?.owner,enabled:context.enabled,blocked:context.blocked};return()=>{if(committed.current?.context===context)committed.current=null;};});
 useLayoutEffect(()=>{const element=elementRef.current;if(controller.current?.element===element)return;controller.current?.dispose();controller.current=null;surface.current=element;if(!element)return;const current=createViewerWheelController({element,readContext:()=>committed.current?.context,ownsEvent:(event,options)=>{if(surface.current!==element)return false;const custom=committed.current?.ownsEvent;if(custom)return custom(event,options);const atlasLabel=atlasLabelOwnsWheel(event,element);if(options.atlas)return (event.target?.tagName==='CANVAS'||atlasLabel)&&element.contains(event.target);if(event.target?.closest?.('.atlas-chromosome-label'))return atlasLabel;return !genomeWheelOwnedByControl(event);}});controller.current=current;});
 useLayoutEffect(()=>()=>{controller.current?.dispose();controller.current=null;surface.current=null;},[]);
 const classify=useRef((event,options)=>controller.current?.classify(event,options)??null);
 return useMemo(()=>({classify:classify.current}),[]);
}
