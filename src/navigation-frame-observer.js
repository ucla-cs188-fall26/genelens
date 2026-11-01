import {observeSceneAfterRender} from './scene-after-render-observer.js';
// Local renderer timing only. Observes one actual scene frame; never paints,
// requests work, changes the camera, or treats a frame as sequence readiness.
export function observeNavigationFrame({scene,measurement}){
 if(!scene?.isScene||typeof scene.onAfterRender!=='function')throw TypeError('Actual scene callback required.');
 let active=true,attempted=false,started=false,finished=false;

 const current=()=>{try{return active&&measurement?.isCurrent()===true;}catch{return false;}};
 const mark=stage=>{try{return measurement.mark(stage)===true;}catch{return false;}};
 const stop=observeSceneAfterRender(scene,()=>{if(started&&!finished&&current()){finished=true;const accepted=mark('critical-frame-end');if(accepted&&globalThis.__BIOLENS_INPUT_PRESENTATION_DRAW_TRACE__===true){try{globalThis.performance?.mark('biolens-navigation:scene-after-render');}catch{}} }});
 return Object.freeze({begin(){if(!attempted&&current()){attempted=true;started=mark('critical-frame-start');}},dispose(){active=false;stop();}});
}
