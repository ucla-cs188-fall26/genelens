import {observeSceneAfterRender} from './scene-after-render-observer.js';
const attempts=new WeakMap();
export function observeNavigationLayers({scene,measurement,read}){
 if(typeof measurement?.isCurrent!=='function'||typeof read!=='function')throw TypeError('Exact current navigation and committed layer readers required.');let live=true,done=false;let attempt=attempts.get(measurement);if(!attempt){attempt={configuration:null,retired:false,completed:false};attempts.set(measurement,attempt);}
 const stop=observeSceneAfterRender(scene,()=>{if(!live||done||attempt.retired||attempt.completed||!measurement.isCurrent())return;const state=read();if(!state||state.isCurrent?.()!==true||state.representation?.isCurrent?.()!==true||state.representation.ready!==true)return;if(state.acquisition?.isCurrent?.()!==true||state.automatic?.isCurrent?.()!==true)return;const plans=[state.acquisition.read(),state.automatic.read(),state.annotations];if(plans.some(plan=>!plan||plan.known!==true||!Array.isArray(plan.layers))||!Array.isArray(state.configuration))return;
  if(!attempt.configuration)attempt.configuration=Object.freeze([...state.configuration]);else if(attempt.configuration.length!==state.configuration.length||attempt.configuration.some((value,index)=>value!==state.configuration[index])){attempt.retired=true;return;}
  if(plans.some(plan=>plan.complete!==true))return;const enabledCount=plans.reduce((count,plan)=>count+plan.layers.length,0);if(!state.isCurrent()||!state.representation.isCurrent()||!measurement.isCurrent()||!state.acquisition.isCurrent()||!state.automatic.isCurrent())return;if(measurement.markEnabledLayers?.({enabledCount,empty:enabledCount===0})===true){done=true;attempt.completed=true;}});
 return Object.freeze({dispose(){if(!live)return;live=false;stop();}});
}
