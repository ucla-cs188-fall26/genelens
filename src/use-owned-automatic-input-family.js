import {useEffect,useState} from 'react';
import {prepareOwnedOriginalAutomaticFamily} from './owned-original-automatic-family.js';

// Metadata prewarm only. Reference visibility never waits for this family, and
// its presence grants no authority over settings, model arrays or input DTOs.
export function useOwnedAutomaticInputFamily({scope,workspaceId,owner,enabled=true}) {
  const [prepared,setPrepared]=useState(null);
  useEffect(()=>{
    if(!enabled||!scope||!workspaceId)return;
    const controller=new AbortController();let family=null,stopped=false;
    prepareOwnedOriginalAutomaticFamily({scope,workspaceId,signal:controller.signal}).then(value=>{
      if(stopped){value.release();return;}
      family=value;setPrepared({scope,workspaceId,owner,family:value,error:null});
    },error=>{
      if(!stopped&&error?.name!=='AbortError')setPrepared({scope,workspaceId,owner,family:null,error});
    });
    return()=>{stopped=true;controller.abort();const held=family;family=null;held?.release();};
  },[scope,workspaceId,owner,enabled]);
  const exact=enabled&&prepared!==null&&prepared.scope===scope&&prepared.workspaceId===workspaceId&&prepared.owner===owner;
  return exact?prepared:{scope,workspaceId,owner,family:null,error:null};
}
