import React,{useLayoutEffect,useMemo,useRef} from 'react';
import {useViewportFeedbackPlacement} from './use-viewport-feedback-placement.js';
import {createPortal} from 'react-dom';

function panel(status,onRetry,placement='external'){
 if(!status)return null;
 const reading=status.status==='reading';
 return <section className="saved-workspace-read-status" data-genome-input-owner="saved-workspace-status" data-saved-status-placement={placement} aria-label="Saved workspace read status">
  <p role={reading?'status':'alert'}>{reading?'Reading saved workspace\u2026':`Saved workspace refresh unavailable. Current document and local changes retained. ${status.message}`}</p>
  <button disabled={reading} onClick={onRetry}>Retry saved workspace</button>
 </section>;
}
function ViewportStatus({status,onRetry,sceneElement}){
 const feedback=useViewportFeedbackPlacement(sceneElement),placement=feedback.placement,committed=useRef(null);
 const target=feedback.isCurrent()?placement:null;
 const frame=useMemo(()=>({status,onRetry,host:target,sceneElement}),[status,onRetry,target,sceneElement]);
 useLayoutEffect(()=>{committed.current=frame;return()=>{if(committed.current===frame)committed.current=null;};},[frame]);
 const retry=()=>{const owns=()=>committed.current===frame&&!!frame.status&&frame.status.status!=='reading'&&(frame.host?sceneElement.current===frame.host.scene&&frame.host.scene.parentElement===frame.host.host&&frame.host.host.contains(frame.host.scene)&&frame.host.scene.isConnected!==false&&frame.host.host.isConnected!==false:sceneElement.current==null);if(owns())return frame.onRetry?.();};
 const content=panel(status,retry,target?'viewport':'external');
 return target?createPortal(<div data-viewport-feedback-layer style={feedback.style}>{content}</div>,target.host,feedback.key):content;
}
export default function SavedWorkspaceReadStatus({status,onRetry,sceneElement}){
 // The initial no-scene error state must remain visible and retryable.
 if(sceneElement!==undefined)return <ViewportStatus status={status} onRetry={onRetry} sceneElement={sceneElement}/>;
 return panel(status,onRetry);
}
