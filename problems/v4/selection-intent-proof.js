// Proof only. Not imported by production. Wrapping belongs outside React updaters.
import {retainExactSelectionState} from '../../shared/selection-state.js';
export function createSelectionIntentProof(){
 let generation=0,last=null;
 const wrap=setter=>value=>{generation++;return setter(value);};
 const submit=(request,context,apply)=>{
  if(last&&last.generation===generation&&retainExactSelectionState(last.request,request)===last.request&&retainExactSelectionState(last.context,context)===last.context)return false;
  apply();
  last={request:{...request},context:{...context},generation};
  return true;
 };
 return {wrap,submit};
}
