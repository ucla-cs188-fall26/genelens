import {retainExactSelectionState} from './selection-state.js';

/** Per-mounted owner. Every selection setter invalidates before React queues it.
 * Updaters are forwarded intact: no bookkeeping runs during React replay.
 */
export function createSelectionIntent(){
 let generation=0,last=null;const owner={};
 const wrap=setter=>value=>{generation++;return setter(value);};
 const submit=(request,context,apply)=>{
  if(last&&last.generation===generation&&retainExactSelectionState(last.request,request)===last.request&&retainExactSelectionState(last.context,context)===last.context)return false;
  apply();
  last={request:{...request},context:{...context},generation};
  return true;
 };
 return {wrap,submit,invalidate:()=>{generation++;},capture:()=>Object.freeze({owner,generation}),isCurrent:token=>token?.owner===owner&&token.generation===generation};
}
