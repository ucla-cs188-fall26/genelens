import {useLayoutEffect,useState} from 'react';
import {prepareReferenceStreamPreviewControl} from './reference-stream-preview-control.js';

// Source tokens and numeric viewport coordinates only; queued React state never
// contains the excerpt, a raw reference region, or its DNA-bearing DOM node.
export function useReferenceStreamPreviewControl(source,{center,span,strand='+',enabled=true}){
 const cell=source?.cell,receiver=source?.receiver;
 const [accepted,setAccepted]=useState(null);
 useLayoutEffect(()=>{
  if(!enabled||!cell||!receiver)return;
  const controller=new AbortController();let active=true,control=null;
  if(!receiver.readRoot(cell)){receiver.requestBody(cell);return()=>controller.abort();}
  prepareReferenceStreamPreviewControl({cell,receiver},{center,span,strand},{signal:controller.signal}).then(value=>{
   if(!active){value?.release();return;}
   control=value;setAccepted(Object.freeze({cell,receiver,center,span,strand,control,failed:false}));
  },error=>{if(active&&error?.name!=='AbortError')setAccepted(Object.freeze({cell,receiver,center,span,strand,control:null,failed:true}));});
  return()=>{active=false;controller.abort();control?.release();control=null;};
 },[cell,receiver,center,span,strand,enabled]);
 const matches=enabled&&accepted?.cell===cell&&accepted?.receiver===receiver&&accepted?.center===center&&accepted?.span===span&&accepted?.strand===strand;
 return {control:matches?accepted.control:null,pending:enabled&&!!cell&&!matches,failed:matches&&accepted.failed};
}
