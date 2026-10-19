import path from 'node:path';

const key=file=>{const value=path.resolve(file);return process.platform==='win32'?value.toLowerCase():value;};
/** Physical handles only: not a mutation queue, cache, or logical read admission. */
export function createWorkspaceReadLeases(){
  const targets=new Map();
  function target(file){const id=key(file);if(!targets.has(id))targets.set(id,{leases:new Set(),intent:null});return targets.get(id);}
  function reserve(file){
    const state=target(file);if(state.failed)throw new Error('Workspace reader physical cleanup remains uncertain.');if(state.intent)return null;
    let handle,closing,resolveOpened;
    const opened=new Promise(resolve=>{resolveOpened=resolve;});
    const lease={invalidated:false,
      attach(value){handle=value;resolveOpened();return lease.invalidated?lease.close():Promise.resolve();},
      failedOpen(){resolveOpened();state.leases.delete(lease);},
      close(){
        if(!closing){closing=opened.then(async()=>{if(handle)await handle.close();state.leases.delete(lease);});closing.catch(()=>{state.failed=true;});}
        return closing;
      }
    };
    state.leases.add(lease);return lease;
  }
  function beginWrite(file){
    const state=target(file);if(state.intent)throw new Error('Overlapping canonical workspace writer intent.');
    let release;const done=new Promise(resolve=>{release=resolve;});
    const intent={done};state.intent=intent;
    const drain=Promise.all([...state.leases].map(lease=>{lease.invalidated=true;return lease.close();}));drain.catch(()=>{});
    return {async quiesce(){let timer;try{await Promise.race([drain,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Workspace physical reader coordination deadline exceeded.')),5000);})]);}finally{clearTimeout(timer);}},
      release(){if(state.intent===intent){state.intent=null;release();}}
    };
  }
  return {reserve,beginWrite,blocked:file=>target(file).intent?.done};
}
