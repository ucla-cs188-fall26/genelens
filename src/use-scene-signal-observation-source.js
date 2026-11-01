import {useInsertionEffect,useMemo,useRef} from 'react';
import {prepareSceneSignalObservation,readSceneSignalObservationSourceIdentity} from './scene-signal-observation.js';

// Camera changes update the committed workspace reader without retiring the
// biological source. Construction cancellation and source retirement differ.
export function useSceneSignalObservationSource({workspace,publicationOwner,evidenceScope,state,historyIndex=null,draftPending=false,strand='+',generation}){
 const scope=publicationOwner?.readSupport(workspace)?.scope;
 const browsingReference=!!state?.browsingReference;
 // Reference browsing uses absolute provider coordinates. Moving its window or
 // replacing streamed DNA does not change the biological mapping. Working DNA
 // retains its full edit/reference mapping instead.
 const start=browsingReference?null:state?.start,sequence=browsingReference?null:state?.sequence,sequenceRevisionId=browsingReference?null:state?.sequenceRevision?.id,reference=browsingReference?null:state?.reference,sourceGeneration=browsingReference?null:generation;
 const mapping=useMemo(()=>Object.freeze({workspaceId:workspace?.id,genome:state?.genome,chrom:state?.chrom,start,sequence,sequenceRevisionId,reference,strand,historyIndex,draftPending,browsingReference}),[workspace?.id,state?.genome,state?.chrom,start,sequence,sequenceRevisionId,reference,strand,historyIndex,draftPending,browsingReference,sourceGeneration,scope?.ledger,scope?.actorId,scope?.sessionToken,evidenceScope?.ledger,evidenceScope?.actorId,evidenceScope?.sessionToken]);
 const owner=useMemo(()=>({controller:new AbortController()}),[mapping,publicationOwner]);
 const committed=useRef(null);
 useInsertionEffect(()=>{const value={workspace,scope,evidenceScope,mapping,owner};committed.current=value;return()=>{if(committed.current===value)committed.current=null;};},[workspace,scope,evidenceScope,mapping,owner]);
 useInsertionEffect(()=>()=>owner.controller.abort(),[owner]);
 return useMemo(()=>{
  const read=()=>committed.current?.owner===owner?committed.current:null;
  const current=()=>!!(read()?.scope||read()?.evidenceScope)&&!owner.controller.signal.aborted&&mapping.historyIndex===null&&!mapping.draftPending&&(!mapping.browsingReference||!!read()?.evidenceScope);
  const prepare=(track,projection,{limit,signal,presentation=false}={})=>{
   const value=read();if(!value||!current())return null;
   return prepareSceneSignalObservation(track,projection,{workspace:value.workspace,scope:value.scope,evidenceScope:value.evidenceScope,readWorkspace:()=>read()?.workspace,readMapping:()=>read()?.mapping,isCurrent:current,limit,presentation,signal:signal?AbortSignal.any([signal,owner.controller.signal]):owner.controller.signal,sourceSignal:owner.controller.signal});
  };
  Object.defineProperty(prepare,'sourceIdentity',{value:track=>{
   const value=read();return value&&current()?readSceneSignalObservationSourceIdentity(track,{workspace:value.workspace,scope:value.scope,evidenceScope:value.evidenceScope,mapping:value.mapping,isCurrent:current}):null;
  }});
  return Object.freeze(prepare);
 },[owner,mapping]);
}
