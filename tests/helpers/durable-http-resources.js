import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// Harness bounds only; never alter product read/ACK deadlines or fault injection.
export async function bounded(promise,label='request'){
 let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Harness deadline: '+label)),10000);})]);}finally{clearTimeout(timer);}
}

/** Test-owned resources, registered before asynchronous fixture initialization. */
export async function createDurableHttpResources(t,prefix){
 assert.match(prefix,/^biolens-durable-[a-z-]+-$/);
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),prefix));
 const tasks=new Set(),clients=new Set(),connections=new Set();let server,wss,persistence,peers,beforeCleanup=()=>{};
 function track(promise){tasks.add(promise);promise.then(()=>tasks.delete(promise),()=>tasks.delete(promise));return promise;}
 t.after(async()=>{
  beforeCleanup();
  await bounded(Promise.allSettled([...tasks]),'writer/read cleanup');
  for(const client of clients)client.terminate();
  for(const peer of peers?.values()||[])peer.socket.terminate();
  for(const socket of connections)socket.destroy();
  if(server?.listening)await bounded(new Promise(resolve=>server.close(resolve)),'server cleanup');
  wss?.close();
  if(persistence){
   await bounded((async()=>{while(persistence.committedReadStats().active)await new Promise(resolve=>setImmediate(resolve));})(),'read cleanup');
   assert.equal(persistence.committedReadStats().active,0);
  }
  assert.equal(path.dirname(directory),path.resolve(os.tmpdir()));
  assert.ok(path.basename(directory).startsWith(prefix));
  await fs.rm(directory,{recursive:true,force:true});
 });
 return {directory,clients,track,
  attach(values){
   if(values.persistence)persistence=values.persistence;
   if(values.wss)wss=values.wss;
   if(values.peers)peers=values.peers;
   if(values.beforeCleanup)beforeCleanup=values.beforeCleanup;
   if(values.server){assert.equal(server,undefined,'Attach one HTTP server only');server=values.server;server.on('connection',socket=>{connections.add(socket);socket.on('close',()=>connections.delete(socket));});}
  }
 };
}
