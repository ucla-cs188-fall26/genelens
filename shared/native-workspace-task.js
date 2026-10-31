// Preserve a real task boundary for each original bounded native work slice.
// Microtasks would starve input; recursive timers incur browser nesting clamps.
export function yieldNativeWorkspaceTask(){
 const scheduler=globalThis.scheduler;
 if(typeof scheduler?.yield==='function')return scheduler.yield();
 if(typeof window!=='undefined'&&typeof globalThis.MessageChannel==='function')return new Promise((resolve,reject)=>{
  const channel=new globalThis.MessageChannel();
  const close=()=>{channel.port1.onmessage=null;channel.port1.onmessageerror=null;channel.port1.close();channel.port2.close();};
  channel.port1.onmessage=()=>{close();resolve();};
  channel.port1.onmessageerror=()=>{close();reject(Error('Native workspace continuation task failed.'));};
  try{channel.port2.postMessage(null);}catch(error){close();reject(error);}
 });
 return new Promise(resolve=>setTimeout(resolve,0));
}
