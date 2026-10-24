// Local renderer timing only. Observes one actual scene frame; never paints,
// requests work, changes the camera, or treats a frame as sequence readiness.
export function observeNavigationFrame({scene,measurement}){
 if(!scene?.isScene||typeof scene.onAfterRender!=='function')throw TypeError('Actual scene callback required.');
 let active=true,attempted=false,started=false,finished=false;
 const previous=scene.onAfterRender;
 const current=()=>{try{return active&&measurement?.isCurrent()===true;}catch{return false;}};
 const mark=stage=>{try{return measurement.mark(stage)===true;}catch{return false;}};
 function after(...args){
  // Preserve receiver, arguments, result and exception behavior of the callback
  // that already belonged to this scene. A failed render is not a finished frame.
  const result=previous.apply(this,args);
  if(this===scene&&started&&!finished&&current()){finished=true;mark('critical-frame-end');}
  return result;
 }
 scene.onAfterRender=after;
 return Object.freeze({begin(){if(!attempted&&current()){attempted=true;started=mark('critical-frame-start');}},dispose(){active=false;if(scene.onAfterRender===after)scene.onAfterRender=previous;}});
}
