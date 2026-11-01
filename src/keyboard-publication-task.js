// One pending publication cell and one animation-frame gate. No document/body
// authority: callers retain the original committed-owner checks at consumption.
export function createKeyboardPublicationTask({scheduleFrame=callback=>globalThis.requestAnimationFrame(callback),cancelFrame=id=>globalThis.cancelAnimationFrame(id)}={}){
 let alive=true,pending=null,gate=null;const cells=new WeakMap();
 const close=(cell,abortQueued=true)=>{const controller=cell.controller,channel=cell.channel,frame=cell.frame;cell.controller=null;cell.channel=null;cell.frame=null;if(controller&&abortQueued)controller.abort();if(channel){channel.port1.onmessage=null;channel.port1.onmessageerror=null;channel.port1.close();channel.port2.close();}if(frame!==null)cancelFrame(frame);};
 const retire=cell=>{if(!cell)return;cell.callback=null;cells.delete(cell.token);if(pending===cell)pending=null;close(cell);};
 const cancel=token=>retire(cells.get(token));
 const report=error=>{if(typeof globalThis.reportError==='function')try{globalThis.reportError(error);return;}catch{}scheduleFrame(()=>{throw error;});};
 const fallback=cell=>{if(!alive||pending!==cell||!cell.callback)return;cell.frame=scheduleFrame(()=>run(cell,false));};
 function run(cell,gated){
  if(!alive||pending!==cell||!cell.callback)return;
  const callback=cell.callback;cell.callback=null;cells.delete(cell.token);pending=null;
  // Reserve the gate before invoking user code; an owned synchronous commit can
  // reenter or cancel the controller. Queue gate release only AFTER that commit
  // has invalidated the demand renderer, preserving its next-frame opportunity.
  const marker=gated?{frame:null}:null;if(marker)gate=marker;
  try{close(cell,false);if(!alive||marker&&gate!==marker)return;return callback();}finally{if(marker&&alive&&gate===marker)marker.frame=scheduleFrame(()=>{if(!alive||gate!==marker)return;gate=null;if(pending)start(pending);});}
 }
 function start(cell){
  if(!alive||pending!==cell||!cell.callback||gate)return;
  const scheduler=globalThis.scheduler;
  if(typeof scheduler?.postTask==='function'){
   const controller=new AbortController();cell.controller=controller;
   try{Promise.resolve(scheduler.postTask(()=>{try{return run(cell,true);}catch(error){report(error);}},{priority:'user-blocking',signal:controller.signal})).catch(()=>{if(alive&&pending===cell&&cell.callback&&!controller.signal.aborted){close(cell);fallback(cell);}});return;}
   catch{close(cell);fallback(cell);return;}
  }
  if(typeof window!=='undefined'&&typeof globalThis.MessageChannel==='function'){
   try{const channel=new globalThis.MessageChannel();cell.channel=channel;channel.port1.onmessage=()=>run(cell,true);channel.port1.onmessageerror=()=>{if(pending===cell&&cell.callback){close(cell);fallback(cell);}};channel.port2.postMessage(null);return;}
   catch{close(cell);fallback(cell);return;}
  }
  fallback(cell);
 }
 return {request(callback){if(typeof callback!=='function')throw TypeError('Keyboard publication callback required.');if(!alive)return null;const previous=pending,token=Object.freeze({}),cell={token,callback,controller:null,channel:null,frame:null};cells.set(token,cell);pending=cell;if(previous)retire(previous);start(cell);return token;},cancel,dispose(){if(!alive)return;alive=false;if(pending)retire(pending);const old=gate;gate=null;if(old?.frame!==null&&old?.frame!==undefined)cancelFrame(old.frame);}};
}
