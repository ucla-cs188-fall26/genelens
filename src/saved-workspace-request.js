import {api} from './api.js';

export const SAVED_WORKSPACE_READ_TIMEOUT=20000;
// A read-observation deadline, not a save ACK deadline or retry policy.
export function createSavedWorkspaceRequest({request=api,setTimer=setTimeout,clearTimer=clearTimeout,timeoutMs=SAVED_WORKSPACE_READ_TIMEOUT,preparePublication}={}){
  if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>SAVED_WORKSPACE_READ_TIMEOUT)throw new Error('Invalid saved-workspace read deadline.');
  if(preparePublication!==undefined&&typeof preparePublication!=='function')throw TypeError('Explicit workspace publication producer required.');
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
    try{return await Promise.race([Promise.resolve().then(async()=>{
      const publication=preparePublication===undefined?workspacePublication:await preparePublication(controller.signal);
      if(controller.signal.aborted)throw new DOMException('Saved workspace read retired.','AbortError');
      return request(url,undefined,{signal:controller.signal,...(publication===undefined?{}:{workspacePublication:publication})});
    }),deadline]);}
    finally{settled=true;clearTimer(timer);}
  };
}

export const readSavedWorkspaceRequest=createSavedWorkspaceRequest();
