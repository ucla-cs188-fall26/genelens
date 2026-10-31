import {useCallback,useLayoutEffect,useRef,useState} from 'react';
import {prepareReferenceStreamOpenControl,updateReferenceStreamOpenControl,retireReferenceStreamOpenControl} from './reference-stream-open-control.js';
export function useReferenceStreamOpenControl(source,{enabled,span,handlers}){
 const [accepted,setAccepted]=useState(null),[attempt,setAttempt]=useState(0),latest=useRef(null),retryIntent=useRef(null);
 const input={value:{cell:source?.cell,receiver:source?.receiver,enabled,span,handlers}};
 useLayoutEffect(()=>{latest.current=input;return()=>{input.value=null;if(latest.current===input)latest.current=null;};});
 const cell=source?.cell,receiver=source?.receiver;
 useLayoutEffect(()=>{
  if(!cell||!receiver)return;
  const controller=new AbortController();let control=null,active=true;
  prepareReferenceStreamOpenControl({cell,receiver},{signal:controller.signal}).then(value=>{if(!active){retireReferenceStreamOpenControl(value);return;}control=value;setAccepted(Object.freeze({cell,receiver,control}));},error=>{if(active&&error?.name!=='AbortError'){retryIntent.current=null;const current=latest.current?.value;if(current?.cell===cell&&current.receiver===receiver&&receiver.readApp(cell))current.handlers.fail(error.message);setAccepted(Object.freeze({cell,receiver,failed:true}));}});
  return()=>{active=false;controller.abort();if(control){updateReferenceStreamOpenControl(control,null);retireReferenceStreamOpenControl(control);control=null;}};
 },[cell,receiver,attempt]);
 const control=accepted?.cell===cell&&accepted?.receiver===receiver?accepted.control??null:null;
 useLayoutEffect(()=>{if(!control)return;updateReferenceStreamOpenControl(control,latest.current?.value??null);const request=retryIntent.current;if(request?.cell===cell&&request.receiver===receiver){retryIntent.current=null;if(latest.current?.value?.enabled)void control.invoke();}return()=>{updateReferenceStreamOpenControl(control,null);};});
 const retry=useCallback(()=>{const current=latest.current?.value;if(!current||!cell||!receiver||current.cell!==cell||current.receiver!==receiver||!current.enabled||!receiver.readApp(cell))return false;retryIntent.current={cell,receiver};setAccepted(null);setAttempt(value=>value+1);return true;},[cell,receiver]);
 const failed=accepted?.cell===cell&&accepted?.receiver===receiver&&accepted.failed===true;
 return {control,pending:!!cell&&!control&&!failed,failed,retry};
}
