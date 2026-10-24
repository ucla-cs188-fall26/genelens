import {retainExactSelectionState} from './selection-state.js';
const captures=new WeakMap();
export function readSelectionIntent(token){const captured=token&&captures.get(token);return !!captured&&captured.state.generation===captured.generation;}

/** Per-mounted owner. Every selection setter invalidates before React queues it.
 * Updaters are forwarded intact: no bookkeeping runs during React replay.
 */
export function createSelectionIntent(){
 let last=null;const owner={},state={generation:0};
 const wrap=setter=>value=>{state.generation++;return setter(value);};
 const submit=(request,context,apply)=>{
  if(last&&last.generation===state.generation&&retainExactSelectionState(last.request,request)===last.request&&retainExactSelectionState(last.context,context)===last.context)return false;
  apply();
  last={request:{...request},context:{...context},generation:state.generation};
  return true;
 };
 return {wrap,submit,invalidate:()=>{state.generation++;},capture:()=>{const token=Object.freeze({owner,generation:state.generation});captures.set(token,{state,generation:state.generation});return token;},isCurrent:token=>token?.owner===owner&&token.generation===state.generation};
}
