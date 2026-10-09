// Effect cleanup may be immediately followed by setup in React StrictMode.
// Delay disposal one microtask and cancel it if that exact resource is retained.
const leases=new WeakMap();
export function retainDisposable(resource,schedule=queueMicrotask){
  let entry=leases.get(resource);if(!entry){entry={count:0,version:0,disposed:false};leases.set(resource,entry);}
  if(entry.disposed)throw Error('Cannot retain an already disposed resource.');
  entry.count++;entry.version++;let released=false;
  return()=>{if(released)return;released=true;entry.count--;const version=++entry.version;schedule(()=>{if(entry.count===0&&entry.version===version&&!entry.disposed){entry.disposed=true;resource.dispose();}});};
}
