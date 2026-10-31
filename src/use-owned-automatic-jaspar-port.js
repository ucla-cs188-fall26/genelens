import {useEffect,useMemo,useState} from 'react';
import {prepareOwnedAutomaticJasparPort} from './owned-automatic-jaspar-port.js';
// React scheduling/bootstrap is not a source certificate or a whole-heap
// funding claim. The actual App port and public body have separate grants.
export function useOwnedAutomaticJasparAppPort({governor,family,scope,workspaceId}){
 const owner=useMemo(()=>({port:null,closed:false}),[governor]),[prepared,setPrepared]=useState(null);
 useEffect(()=>{owner.closed=false;return()=>{owner.closed=true;const held=owner.port;owner.port=null;held?.release();};},[owner]);
 useEffect(()=>{
  if(!governor||owner.closed||owner.port||!family||!scope||!workspaceId)return;
  const controller=new AbortController();let stopped=false;
  prepareOwnedAutomaticJasparPort({family,scope,workspaceId,signal:controller.signal}).then(port=>{
   if(stopped||owner.closed){port.release();return;}owner.port=port;setPrepared({owner,port,error:null});
  },error=>{if(!stopped&&!owner.closed&&error?.name!=='AbortError')setPrepared({owner,port:null,error});});
  return()=>{stopped=true;controller.abort();};
 },[owner,governor,family,scope,workspaceId]);
 return prepared?.owner===owner?prepared:{owner,port:null,error:null};
}