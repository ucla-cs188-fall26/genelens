import {api} from './api.js';

export const SAVED_WORKSPACE_READ_TIMEOUT=20000;
// A read-observation deadline, not a save ACK deadline or retry policy.
export function createSavedWorkspaceRequest({request=api,setTimer=setTimeout,clearTimer=clearTimeout,timeoutMs=SAVED_WORKSPACE_READ_TIMEOUT}={}){
  if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>SAVED_WORKSPACE_READ_TIMEOUT)throw new Error('Invalid saved-workspace read deadline.');
  return async function readSavedWorkspaceRequest(url,workspacePublication){
    if(typeof url!=='string'||!/^\/workspaces\/[A-Za-z0-9_-]{1,128}$/.test(url))throw new Error('A saved-workspace detail path is required.');
    const controller=new AbortController();let timer,settled=false;
    const deadline=new Promise((_,reject)=>{
      timer=setTimer(()=>{
        if(settled)return;
        const error=new Error('Reading the saved workspace remains unconfirmed. Current document and local changes are retained; retry the read explicitly.');
        error.name='SavedWorkspaceReadTimeout';
        reject(error);controller.abort();
      },timeoutMs);
    });
    try{return await Promise.race([Promise.resolve().then(()=>request(url,undefined,{signal:controller.signal,...(workspacePublication===undefined?{}:{workspacePublication})})),deadline]);}
    finally{settled=true;clearTimer(timer);}
  };
}

export const readSavedWorkspaceRequest=createSavedWorkspaceRequest();
