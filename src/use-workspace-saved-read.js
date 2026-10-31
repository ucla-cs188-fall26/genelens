import {useEffect,useRef,useState} from 'react';
import {readSavedWorkspaceRequest,createSavedWorkspaceRequest} from './saved-workspace-request.js';
import {isWorkspacePublicationCandidate,isWorkspaceSourceRetirement,isWorkspaceDocumentHandoffRequired} from './owned-workspace-publication.js';

// Presentation race identity only; these tokens retain no workspace/session
// payload and confer no source permission or publication authority.
const readIdentities=new WeakMap();
function readIdentity(value){if(!value||typeof value!=='object')return value;let identity=readIdentities.get(value);if(!identity){identity=Symbol();readIdentities.set(value,identity);}return identity;}
const readRevision=workspace=>typeof workspace?.revision==='number'?workspace.revision:undefined;

// Presentation ownership only: no document cache, save queue or retry timer.
export function createSavedWorkspaceReader({owner,workRef,statusIdentity,authIdentity,loadGeneration,readAccept,readHistory=()=>null,setStatus,request=readSavedWorkspaceRequest,publicationOwner}){
  const baseCurrent=options=>owner.current.alive&&statusIdentity.current?.userId===options.userId&&(!authIdentity||authIdentity.current.phase==='verified')&&workRef.current?.id===options.ownerWorkspaceId&&loadGeneration.current===options.generation&&readHistory()===options.historyIndex;
  async function readSavedWorkspace(input){
    const options={historyIndex:readHistory(),...input,ownerWorkspaceId:Object.hasOwn(input,'ownerWorkspaceId')?input.ownerWorkspaceId:input.workspaceId};
    const destination=owner.current.request?.options?.reason==='workspace-choice'?owner.current.request.options:owner.current.issue?.reason==='workspace-choice'?owner.current.issue:null;
    if(options.reason!=='workspace-choice'&&destination&&baseCurrent(destination))return {status:'obsolete'};
    const sourceController=publicationOwner===undefined?null:new AbortController();
    const token={options,pending:true,sourceIdentity:readIdentity(workRef.current),sourceRevision:readRevision(workRef.current),sessionIdentity:readIdentity(authIdentity?.current),...(sourceController?{sourceController}:{})};
    const sameSession=()=>readIdentity(authIdentity?.current)===token.sessionIdentity;
    const current=()=>owner.current.request===token&&baseCurrent(options)&&sameSession()&&(!options.isCurrent||options.isCurrent())&&owner.current.request===token&&baseCurrent(options)&&sameSession();
    if(!baseCurrent(options)||options.isCurrent&&!options.isCurrent())return {status:'obsolete'};
    owner.current.request?.sourceController?.abort();owner.current.request=token;owner.current.issue=null;setStatus({status:'reading',workspaceId:options.workspaceId});
    let publication,clearDeadlineSignal,documentHandoff;
    try{
      const ownedRequest=publicationOwner===undefined?request:createSavedWorkspaceRequest({
        preparePublication:async signal=>{
          if(!publicationOwner)throw Object.assign(Error('Workspace publication resources are pending.'),{name:'UnpreparableInputError'});
          const stop=()=>sourceController.abort();signal.addEventListener('abort',stop,{once:true});clearDeadlineSignal=()=>signal.removeEventListener('abort',stop);if(signal.aborted)stop();
          publication=await publicationOwner.beginRead({workspaceId:options.workspaceId,isCurrent:current,signal:sourceController.signal,retainIdenticalCurrent:options.reason==='socket-sync',workspaceChoice:options.reason==='workspace-choice'&&options.workspaceId!==options.ownerWorkspaceId,readFollowing:options.readFollowing,fromRevision:options.fromRevision});return publication;
        },
        ...(request===readSavedWorkspaceRequest?{}:{request:(url,_body,options)=>request(url,options.workspacePublication)}),
      });
      const workspace=await ownedRequest('/workspaces/'+options.workspaceId);
      if(!current())return {status:'obsolete'};
      if(workspace?.id!==options.workspaceId)throw new Error('The saved workspace does not match the requested workspace.');
      if(publication!==undefined&&!isWorkspacePublicationCandidate(workspace,publication))throw Object.assign(Error('Saved workspace has no original owned source publication.'),{name:'UnpreparableInputError'});
      if(options.apply)options.apply(workspace,{explicitReadRetry:options.explicitReadRetry===true});
      else if(workspace.revision>=workRef.current.revision)readAccept()(workspace);
      // Applying an explicit destination may synchronously change owner/generation.
      if(owner.current.request===token){owner.current.request=null;owner.current.issue=null;setStatus(null);}
      return {status:'available',workspace};
    }catch(error){
      if(!current())return {status:'obsolete'};
      if(options.reason==='workspace-choice'&&isWorkspaceDocumentHandoffRequired(error)&&error.workspaceId===options.workspaceId){
        documentHandoff={status:'document-handoff',workspaceId:options.workspaceId};
      }else{
      // A newer native head can retire an identical-body comparison while this
      // read's actor/workspace/navigation tuple remains current. That canceled
      // observation is not a failed saved refresh. Require the ORIGINAL source
      // retirement brand AND actual head/session supersession; ordinary aborts,
      // network failures, deadlines and resource refusals retain their retry UI.
      // A change to current A cannot satisfy an explicit destination B read.
      if(options.workspaceId===options.ownerWorkspaceId&&isWorkspaceSourceRetirement(error)&&(readIdentity(workRef.current)!==token.sourceIdentity||!Object.is(readRevision(workRef.current),token.sourceRevision)||readIdentity(authIdentity?.current)!==token.sessionIdentity)){
        if(owner.current.request===token){owner.current.request=null;owner.current.issue=null;setStatus(null);}
        return {status:'obsolete'};
      }
      // Retry is a new read, not continuation of an obsolete socket instance.
      owner.current.issue={...options,isCurrent:undefined};
      setStatus({status:'unavailable',workspaceId:options.workspaceId,message:error.message,httpStatus:error.status});
      return {status:'unavailable',error};
      }
    }finally{
      clearDeadlineSignal?.();
      if(publication!==undefined)publicationOwner.finishRead(publication);
      token.pending=false;
      if(owner.current.request===token&&!current()){owner.current.request=null;owner.current.issue=null;if(owner.current.alive)setStatus(null);}
    }
    if(documentHandoff){
      if(!current())return {status:'obsolete'};
      owner.current.request=null;owner.current.issue=null;setStatus(null);
      options.onDocumentHandoff?.(documentHandoff);
      return documentHandoff;
    }
  }
  function retrySavedWorkspace(){
    if(owner.current.request?.pending)return Promise.resolve({status:'reading'});
    const issue=owner.current.issue;
    if(!issue||!baseCurrent(issue))return Promise.resolve({status:'obsolete'});
    return readSavedWorkspace({...issue,explicitReadRetry:true});
  }
  return {readSavedWorkspace,retrySavedWorkspace};
}

export function useWorkspaceSavedRead({workRef,statusIdentity,authIdentity,loadGeneration,readAccept,readHistory,workspaceId,userId,historyIndex=null,publicationOwner}){
  const owner=useRef({alive:true,request:null,issue:null}),[savedReadStatus,setStatus]=useState(null);
  const generation=loadGeneration.current;
  useEffect(()=>{owner.current.alive=true;return()=>{owner.current.alive=false;owner.current.request?.sourceController?.abort();owner.current.request=null;owner.current.issue=null;};},[]);
  useEffect(()=>{
    const options=owner.current.request?.options||owner.current.issue;
    if(options&&(options.userId!==statusIdentity.current?.userId||options.ownerWorkspaceId!==workRef.current?.id||options.generation!==loadGeneration.current||options.historyIndex!==historyIndex)){
      owner.current.request?.sourceController?.abort();owner.current.request=null;owner.current.issue=null;setStatus(null);
    }
  },[workspaceId,userId,generation,historyIndex]);
  return {...createSavedWorkspaceReader({owner,workRef,statusIdentity,authIdentity,loadGeneration,readAccept,readHistory,setStatus,publicationOwner}),savedReadStatus};
}
