import {useEffect,useLayoutEffect,useRef} from 'react';
import {api} from './api.js';
import * as recoveryJournal from './recovery-journal.js';
import {isSyncPaused} from './sync-pause.js';
import {createRecoveryRetryController} from '../shared/recovery-retry-controller.js';

export function useWorkspaceRecovery({workspaceId,userId,isLive,readOnlyProject,syncPaused,canDispatch=()=>true,readUndoDispatchers=()=>undefined,workRef,statusIdentity,recoveryRetry,accept,setRecoveryCount,setRecoveryRetryStatus,setNotice,fail,readSavedWorkspace,loadGeneration,publicationOwner,readFollowing}){
  const committedUndoReader=useRef(null);
  useLayoutEffect(()=>{
    const reader={read:readUndoDispatchers};committedUndoReader.current=reader;
    return()=>{if(committedUndoReader.current===reader)committedUndoReader.current=null;};
  },[readUndoDispatchers]);
  useEffect(() => {
    if (!workspaceId || !userId) {setRecoveryCount(0,statusIdentity.current);return;}
    const identity = { workspaceId, userId };
    let cancelled = false;
    const currentOwner=()=>!cancelled&&workRef.current?.id===identity.workspaceId&&statusIdentity.current?.userId===identity.userId;
    const canRun=()=>!cancelled&&isLive&&!readOnlyProject&&navigator.onLine&&!isSyncPaused(identity)&&workRef.current?.id===identity.workspaceId&&statusIdentity.current?.userId===identity.userId&&canDispatch();
    const recover = async () => {
      try {
        setRecoveryCount(recoveryJournal.list(identity).length,identity);
        if (!canRun()) return {status:'paused'};
        const replayOptions={ ...identity, releaseResponse:response=>{if(response?.workspace)publicationOwner?.releaseDocumentResponse(response.workspace);}, dispatchers:committedUndoReader.current?.read(), shouldContinue:canRun, send: async request => {
          const current=workRef.current,generation=loadGeneration?.current,body={id:request.id,revision:request.revision,type:request.type,payload:request.payload};
          // Bind the original endpoint once; issued ACK funding survives navigation.
          if(publicationOwner&&current?.id!==request.workspaceId)throw new DOMException('Original recovery workspace retired.','AbortError');
          const funding=()=>statusIdentity.current?.userId===identity.userId&&request.userId===identity.userId&&request.workspaceId===identity.workspaceId;
          if(publicationOwner&&!funding())throw new DOMException('Original recovery account retired.','AbortError');
          const response=publicationOwner?await publicationOwner.readRecoveryOperation(current,body,{isCurrent:funding,canPublish:()=>canRun()&&workRef.current===current&&loadGeneration?.current===generation,readFollowing}):await api(`/workspaces/${request.workspaceId}/events`,body);
          // Pausing cancels future dispatch, not an already-sent acknowledgment.
          if (workRef.current?.id === request.workspaceId && statusIdentity.current?.userId === identity.userId && response.workspace?.revision >= workRef.current.revision) accept(response.workspace);
          return response;
        }};
        let result=await recoveryJournal.replay(replayOptions);
        // A previous effect may have stopped the shared in-flight drain. Its
        // successful acknowledgments stand; a new live owner can drain the rest.
        if(result.status==='paused'&&canRun())result=await recoveryJournal.replay(replayOptions);
        if (!cancelled) {
          setRecoveryCount(recoveryJournal.list(identity).length,identity);
          if(result.status==='waiting-intent'&&currentOwner())setNotice(result.reason||'Undo remains retained while its original target is reconciled.');
          if (result.status === "conflict"&&canRun()) {
            // A 409 records an authoritative conflict but carries no successful
            // edit acknowledgment. Refresh that workspace's review inventory.
            const readGeneration=loadGeneration?.current;
            if(readSavedWorkspace)await readSavedWorkspace({...identity,generation:readGeneration,isCurrent:currentOwner,reason:'conflict-inventory'});
            else {
              const refreshed=publicationOwner?await publicationOwner.read(`/workspaces/${identity.workspaceId}`,{isCurrent:currentOwner}):await api(`/workspaces/${identity.workspaceId}`);
              if(currentOwner()&&refreshed.revision>=workRef.current.revision)accept(refreshed);
            }
            if(currentOwner()&&(!loadGeneration||loadGeneration.current===readGeneration))setNotice("Recovered operations need conflict review. The original proposals remain saved locally.");
          }
        }
        return result;
      } catch(error) { if (currentOwner()) fail(error.message);return {status:'pending',retryable:false,error:error.message}; }
    };
    const controller=createRecoveryRetryController({run:recover,canRun,onState:state=>{if(!cancelled)setRecoveryRetryStatus({...identity,...state});}});
    recoveryRetry.current={...identity,controller};
    setRecoveryRetryStatus({...identity,...controller.state()});
    const activate=()=>{controller.stop();const checkpoint=controller.state();recover().then(result=>{if(!cancelled&&controller.state()===checkpoint)controller.start(result);});};
    const suspend=()=>controller.stop();
    activate();window.addEventListener('online',activate);window.addEventListener('offline',suspend);
    return()=>{cancelled=true;controller.dispose();if(recoveryRetry.current?.controller===controller)recoveryRetry.current=null;window.removeEventListener('online',activate);window.removeEventListener('offline',suspend);};
  // Capture callbacks from the dependency-changing render, exactly as the
  // original inline effect did. Fresh callback identities must not restart it.
  // Collaboration socket churn is not a network reconnection and must not
  // replenish the bounded HTTP-save retry budget. Window online/offline events
  // above handle actual connectivity transitions independently.
  }, [workspaceId,userId,syncPaused,isLive,readOnlyProject]);
}
