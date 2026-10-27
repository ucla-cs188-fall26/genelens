// One private subscription per actual scene avoids chains of disposed diagnostic
// wrappers. Existing renderer callback always runs first with its exact semantics.
const observers=new WeakMap();
export function observeSceneAfterRender(scene,listener){
 if(!scene?.isScene||typeof scene.onAfterRender!=='function'||typeof listener!=='function')throw TypeError('Actual scene and diagnostic listener required.');
 let entry=observers.get(scene);
 if(!entry||scene.onAfterRender!==entry.wrapper){
  const previous=scene.onAfterRender,listeners=new Set();
  entry={previous,listeners,wrapper:null};
  entry.wrapper=function(...args){const result=previous.apply(this,args);if(this===scene)for(const notify of [...listeners])if(listeners.has(notify)){try{notify();}catch{}}return result;};
  observers.set(scene,entry);scene.onAfterRender=entry.wrapper;
 }
 entry.listeners.add(listener);let active=true;
 return()=>{if(!active)return;active=false;entry.listeners.delete(listener);if(!entry.listeners.size){if(scene.onAfterRender===entry.wrapper)scene.onAfterRender=entry.previous;if(observers.get(scene)===entry)observers.delete(scene);}};
}
