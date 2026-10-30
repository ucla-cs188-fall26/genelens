import {api} from './api.js';
import {readSavedWorkspaceRequest} from './saved-workspace-request.js';
import {readLocal} from '../shared/layout-preferences.js';
import {geneExons} from '../shared/gene-annotation.js';
import {activateWorkspaceFieldActor} from './workspace-field-owner.js';
import {retireDocumentOpenRead} from './document-open-read.js';

const continuityFunding=new WeakMap();
function clearContinuity(cell){
 if(!cell)return;const funding=continuityFunding.get(cell);continuityFunding.delete(cell);
 // All reentry contexts share this original cell: clear every escaped payload
 // alias before its exact old backing reference can be refunded.
 cell.workspace=null;cell.actor=null;funding?.release();
}

// Per-render callbacks with canonical shared auth/session/transport owners.
export function createWorkspaceAuthTransitions({authController,authFlight,authIdentity,workRef,statusIdentity,loadGeneration,workspaceListRequest,viewTimer,gestureSamples,navigationPreviewRef,socket,recoveryRetry,captureModalSession,isCurrentModalSession,invalidateModalOwner,fetchWorkspaceList,accept,setNavigationPreview,setWork,setWorkspaces,setPeers,setOnline,setPlaying,setModal,setAuthPhase,setAuthSessionError,setAuthDocumentError,setBusy,setHistoryIndex,setUser,setAuth,setNotice,pauseReadRetryRecovery,documentOpenRead,readWorkspace=readSavedWorkspaceRequest,publicationOwner}){
  function releaseAuthContinuity(){const context=authFlight.current;if(!context)return;clearContinuity(context.continuity);context.continuity=undefined;}
  function releaseContextContinuity(context){if(authFlight.current!==context)return;clearContinuity(context.continuity);context.continuity=undefined;}
  function retireAuthWorkspace(handle,kind){
    if(!authController.current.isCurrent(handle))return null;
    if(handle.joined&&authFlight.current?.handle.token===handle.token)return authFlight.current;
    const current=workRef.current,previous=authFlight.current;
    let continuity=previous?.continuity?.workspace?previous.continuity:undefined;
    if(current&&(continuity?.workspace!==current||continuity.actor!==authIdentity.current.userId)){
      continuity={workspace:current,actor:authIdentity.current.userId};
      const funding=publicationOwner?.captureAuthContinuity?.(current);if(funding)continuityFunding.set(continuity,funding);
    }
    publicationOwner?.retireSession();
    retireDocumentOpenRead(documentOpenRead);
    activateWorkspaceFieldActor(null);
    const modalWorkspaceId=current?.id??authIdentity.current.modalWorkspaceId;
    authIdentity.current={phase:'pending',userId:null,modalWorkspaceId};
    ++loadGeneration.current;workspaceListRequest.current=null;
    clearTimeout(viewTimer.current);gestureSamples.current=[];
    navigationPreviewRef.current=null;setNavigationPreview(null);
    socket.current?.close();recoveryRetry.current?.controller.stop();
    workRef.current=null;statusIdentity.current={workspaceId:null,userId:null};
    setWork(null);setWorkspaces([]);setPeers([]);setOnline(false);setPlaying(false);
    setModal(value=>value);
    const context={handle,kind,continuity,generation:loadGeneration.current,session:captureModalSession(),join:kind==='bootstrap'?new URLSearchParams(location.search).get('invite'):null};
    authFlight.current=context;if(previous?.continuity!==continuity)clearContinuity(previous?.continuity);setAuthPhase('pending');setAuthSessionError('');setAuthDocumentError('');setBusy('Verifying browser session');
    return context;
  }
  async function loadAuthenticatedWorkspace(me,context){
    const actorCurrent=()=>authController.current.isCurrent(context.handle)&&authIdentity.current.phase==='verified'&&statusIdentity.current?.userId===me.id;
    const owns=()=>actorCurrent()&&context.generation===loadGeneration.current&&isCurrentModalSession(context.session);
    const readDocument=path=>publicationOwner===undefined?readWorkspace(path):publicationOwner.read(path,{isCurrent:owns});
    let list;
    try{
      if(context.readOnlyRetry){
        if(!context.readTargetId){await fetchWorkspaceList(me.id);if(owns()){setAuthDocumentError('Choose a verified workspace. Retrying a read does not create a document.');setBusy('');}return;}
        const prepared=await readDocument('/workspaces/'+context.readTargetId);
        if(!owns())return;
        if(prepared?.id!==context.readTargetId)throw new Error('The saved workspace does not match the requested workspace.');
        if(workRef.current?.id!==prepared.id)pauseReadRetryRecovery({workspaceId:prepared.id,userId:me.id});
        if(context.continuity?.actor===me.id&&context.continuity.workspace.id===prepared.id)workRef.current=context.continuity.workspace;
        else setHistoryIndex(null);
        accept(prepared,{readOnlyRefresh:true,authContinuity:continuityFunding.get(context.continuity)});releaseContextContinuity(context);authIdentity.current.modalWorkspaceId=null;setAuthDocumentError('');setBusy('');return;
      }
      list=await fetchWorkspaceList(me.id);
      if(!actorCurrent())return;
      if(!context.allowFocus||!owns()){if(context.generation===loadGeneration.current)setBusy('');return;}
      if(!list){setAuthDocumentError('Choose a verified workspace or retry workspace loading.');setBusy('');return;}
      let prepared,restoreContinuity=false;
      if(context.join){
        prepared=publicationOwner===undefined?await api('/join',{invite:context.join}):await publicationOwner.readBirth('join',{invite:context.join},{isCurrent:owns});
        context.readTargetId=prepared?.id;
        if(!owns())return;
        history.replaceState(null,'',location.pathname);
        // Successful membership is not contingent on a second list fetch.
        fetchWorkspaceList(me.id).catch(()=>{});
      }else if(context.continuity?.actor===me.id&&list.some(item=>item.id===context.continuity.workspace.id)){
        const id=context.continuity.workspace.id;context.readTargetId=id;prepared=await readDocument('/workspaces/'+id);
        if(prepared?.id!==id)throw new Error('The recovered workspace identity does not match the verified account.');
        restoreContinuity=true;
      }else if(list.length){
        const resume=readLocal(`biolens:resume:${me.id}`),id=list.some(item=>item.id===resume?.workspaceId)?resume.workspaceId:list[0].id;
        context.readTargetId=id;
        prepared=await readDocument('/workspaces/'+id);
        if(prepared?.id!==id)throw new Error('The workspace identity does not match the verified account.');
      }else{
        if(!owns())return;
        prepared=publicationOwner===undefined?await api('/workspaces',{name:'HBB · Human reference demonstration'}):await publicationOwner.readBirth('create',{name:'HBB · Human reference demonstration'},{isCurrent:owns});
        context.readTargetId=prepared?.id;
        if(actorCurrent())fetchWorkspaceList(me.id).catch(()=>{});
      }
      if(!owns())return;
      if(prepared.owner===me.id&&!prepared.state.sequence&&!prepared.events.length){
        const loadRequest={id:crypto.randomUUID(),revision:prepared.revision,type:'load',payload:{demonstration:true}},loaded=publicationOwner===undefined?await api(`/workspaces/${prepared.id}/events`,loadRequest):await publicationOwner.readBootstrapLoad(prepared,loadRequest,{isCurrent:owns});
        if(!owns())return;
        const beforeLoad=prepared;prepared=loaded.workspace||await readDocument('/workspaces/'+prepared.id);publicationOwner?.releaseDocumentResponse(beforeLoad);
        if(!owns())return;
        const demo=prepared.state,gene=demo.tracks.find(track=>track.kind==='genes')?.features[0],exon=gene&&geneExons(gene)[0];
        const viewRequest={id:crypto.randomUUID(),revision:prepared.revision,type:'view',payload:{center:exon?exon.start+Math.min(36,(exon.end-exon.start)/2):demo.start+demo.sequence.length/2,span:72,sceneLevel:'sequence'}},viewed=publicationOwner===undefined?await api(`/workspaces/${prepared.id}/events`,viewRequest):await publicationOwner.readDocumentAction(prepared,viewRequest,{isCurrent:owns});
        if(!owns())return;
        const beforeView=prepared;prepared=viewed.workspace||await readDocument('/workspaces/'+prepared.id);publicationOwner?.releaseDocumentResponse(beforeView);
        if(!owns())return;
      }
      if(!owns())return;
      if(publicationOwner!==undefined&&!publicationOwner.hasCandidate(prepared)){
        const id=prepared.id;prepared=await readDocument('/workspaces/'+id);if(!owns())return;
        if(prepared?.id!==id)throw new Error('The verified source identity does not match the opened workspace.');
      }
      if(restoreContinuity){
        // Fresh server head includes pre-gate issued edits whose ACK was ignored.
        // Same-owner accept reconciles it without resetting scoped draft/context.
        workRef.current=context.continuity.workspace;
      }else setHistoryIndex(null);
      accept(prepared,restoreContinuity?{authContinuity:continuityFunding.get(context.continuity)}:undefined);releaseContextContinuity(context);authIdentity.current.modalWorkspaceId=null;
      setAuthDocumentError('');setBusy('');
    }catch(error){if(owns()){setAuthDocumentError(error.message);setBusy('');}}finally{publicationOwner?.discardReads(owns);}
  }
  async function finishAuthSession(handle,context,alive=()=>true){
    const result=await handle.promise;
    if(!alive()||!context||!authController.current.isCurrent(handle))return;
    if(result.status==='unknown'){
      authIdentity.current={...authIdentity.current,phase:'unknown',userId:null};statusIdentity.current={workspaceId:null,userId:null};
      setAuthPhase('unknown');setAuthSessionError(result.error.message);setBusy('');return;
    }
    const owned=isCurrentModalSession(context.session)&&context.generation===loadGeneration.current,me=result.user;
    if(!me||context.continuity?.actor!==me.id)releaseContextContinuity(context);
    activateWorkspaceFieldActor(me?.id||null);
    authIdentity.current={...authIdentity.current,phase:'verified',userId:me?.id||null,user:me};
    statusIdentity.current={workspaceId:null,userId:me?.id||null};
    invalidateModalOwner(me?.id,authIdentity.current.modalWorkspaceId);
    setUser(me?{...me,newSession:result.createdGuest}:null);setAuthPhase('verified');setAuthSessionError(result.mutationError?.message||'');
    if(!me){setBusy('');return;}
    if(owned&&!result.mutationError&&['login','register','logout'].includes(context.kind)){
      setModal(null);
      if(['login','register'].includes(context.kind))setAuth({name:'',email:'',password:''});
      if(context.kind==='register')setNotice('Account saved');
    }
    const loading={...context,session:captureModalSession(),allowFocus:owned};authFlight.current=loading;
    setBusy('Opening verified workspace');await loadAuthenticatedWorkspace(me,loading);
  }
  async function runAccountMutation(kind,input){
    const handle=authController.current.mutate(kind,input);
    if(!handle.accepted){setAuthSessionError(handle.reason);return;}
    const context=retireAuthWorkspace(handle,kind);await finishAuthSession(handle,context);
  }
  async function retrySessionCheck(){
    const handle=authController.current.reconcile();
    if(!handle.accepted){setAuthSessionError(handle.reason);return;}
    const context=retireAuthWorkspace(handle,'reconcile');await finishAuthSession(handle,context);
  }
  async function retryWorkspaceLoading(){
    const me=authIdentity.current.user,previous=authFlight.current;
    if(!me||authIdentity.current.phase!=='verified'||!previous||previous.readRetryPending||!authController.current.isCurrent(previous.handle))return;
    const context={...previous,generation:++loadGeneration.current,session:captureModalSession(),allowFocus:true,readOnlyRetry:true,readRetryPending:true};authFlight.current=context;
    setAuthDocumentError('');setBusy('Reading saved workspace');try{await loadAuthenticatedWorkspace(me,context);}finally{context.readRetryPending=false;}
  }
  return {retireAuthWorkspace,loadAuthenticatedWorkspace,finishAuthSession,runAccountMutation,retrySessionCheck,retryWorkspaceLoading,releaseAuthContinuity};
}
