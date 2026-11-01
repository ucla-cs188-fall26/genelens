import {useInsertionEffect,useMemo,useRef} from 'react';
import {prepareSceneSignalObservation} from './scene-signal-observation.js';

// Camera changes update the committed workspace reader without retiring the
// biological source. Construction cancellation and source retirement differ.
export function useSceneSignalObservationSource({workspace,publicationOwner,state,historyIndex=null,draftPending=false,strand='+',generation}){
 const scope=publicationOwner?.readSupport(workspace)?.scope;
 const mapping=useMemo(()=>Object.freeze({workspaceId:workspace?.id,genome:state?.genome,chrom:state?.chrom,start:state?.start,sequence:state?.sequence,sequenceRevisionId:state?.sequenceRevision?.id,reference:state?.reference,strand,historyIndex,draftPending,browsingReference:!!state?.browsingReference}),[workspace?.id,state?.genome,state?.chrom,state?.start,state?.sequence,state?.sequenceRevision?.id,state?.reference,strand,historyIndex,draftPending,!!state?.browsingReference,generation,scope?.ledger,scope?.actorId,scope?.sessionToken]);
 const owner=useMemo(()=>({controller:new AbortController()}),[mapping,publicationOwner]);
 const committed=useRef(null);
 useInsertionEffect(()=>{const value={workspace,scope,mapping,owner};committed.current=value;return()=>{if(committed.current===value)committed.current=null;};},[workspace,scope,mapping,owner]);
 useInsertionEffect(()=>()=>owner.controller.abort(),[owner]);
 return useMemo(()=>(track,projection,{limit,signal}={})=>{
  const read=()=>committed.current?.owner===owner?committed.current:null;
  const current=()=>!!read()?.scope&&!owner.controller.signal.aborted&&mapping.historyIndex===null&&!mapping.draftPending&&!mapping.browsingReference;
  const value=read();if(!value||!current())return null;
  return prepareSceneSignalObservation(track,projection,{workspace:value.workspace,scope:value.scope,readWorkspace:()=>read()?.workspace,readMapping:()=>read()?.mapping,isCurrent:current,limit,signal:signal?AbortSignal.any([signal,owner.controller.signal]):owner.controller.signal,sourceSignal:owner.controller.signal});
 },[owner,mapping]);
}
