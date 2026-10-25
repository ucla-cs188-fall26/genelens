import {useMemo,useRef,useLayoutEffect,useEffect,useState,useSyncExternalStore} from 'react';
import {api} from './api.js';
import {workspaceJobs} from './use-workspace-jobs.js';
import {workspaceFieldStore} from './workspace-field-owner.js';
import {createActivityCancellationController} from './activity-cancellation-controller.js';
import {workspaceHasMember} from '../shared/workspace-membership.js';

const empty=Object.freeze({models:[],jobs:[],similarity:[],computations:[]});
function validConfig(value){
  return value!==null&&typeof value==='object'&&!Array.isArray(value)&&typeof value.configured==='boolean'&&typeof value.cancellationSupported==='boolean'&&typeof value.legacyCancellationSupported==='boolean'
    &&(value.configured?typeof value.providerIdentity==='string'&&/^[a-f0-9]{64}$/.test(value.providerIdentity):value.providerIdentity===null)
    &&(!value.cancellationSupported||value.manifest?.cancellation?.supported===true);
}

// Mount unconditionally in App, NOT in the Activity modal. The controller's
// pending original-job slots survive every per-opening authority rotation.
export function useWorkspaceActivityCancellation({enabled=false,work,actorId,sessionToken,scopeOwner,
  readOnly=true,mutationsAllowed=false,readCurrent,isCurrent,request=api,refresh,service=workspaceJobs}){
  const actorEpoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
  const workspaceId=work?.id;
  const snapshot=useSyncExternalStore(listener=>workspaceId?service.subscribe(workspaceId,listener):()=>{},()=>workspaceId?service.snapshot(workspaceId):empty);
  const owner=useMemo(()=>({}),[enabled,workspaceId,actorId,actorEpoch,sessionToken,scopeOwner,readOnly,mutationsAllowed]);
  const metadataOwner=useMemo(()=>({}),[enabled,workspaceId,actorId,actorEpoch,sessionToken,scopeOwner]);
  const committed=useRef(null),controllerSlot=useRef(null),config=useRef(null),configFlight=useRef(null);
  const [notice,setNotice]=useState(null),[configNotice,setConfigNotice]=useState(null);
  const [readyContext,publishCommittedContext]=useState(null);

  function read(expectedOwner){
    try{
      const value=committed.current;
      if(!value||!value.enabled||expectedOwner!==undefined&&value.owner!==expectedOwner||value.readOnly||!value.mutationsAllowed||value.isCurrent?.()!==true)return null;
      if(!workspaceFieldStore.actorAvailable(value.actorId)||workspaceFieldStore.actorVersion()!==value.actorEpoch)return null;
      const actual=value.readCurrent?.(),currentWork=actual?.work;
      if(actual?.authPhase!=='verified'||actual.actorId!==value.actorId||actual.sessionToken!==value.sessionToken||actual.historyIndex!==null||currentWork?.id!==value.workspaceId)return null;
      if(!workspaceHasMember(currentWork,value.actorId)||currentWork.owner!==value.actorId&&currentWork.roles?.[value.actorId]==='viewer')return null;
      return {owner:value.owner,session:value.sessionToken,actorId:value.actorId,actorEpoch:value.actorEpoch,actorAvailable:true,
        readOnly:false,mutationsAllowed:true,workspace:currentWork,snapshot:value.snapshot,
        af3Config:config.current?.metadataOwner===value.metadataOwner?config.current.value:null};
    }catch{return null;}
  }

  useLayoutEffect(()=>{
    committed.current={owner,metadataOwner,enabled,workspaceId,actorId,actorEpoch,sessionToken,readOnly,mutationsAllowed,readCurrent,isCurrent,snapshot,request,refresh,service};
    if(configFlight.current&&configFlight.current.owner!==owner)configFlight.current.controller.abort();
    // Consumers call canCancel during render. Publish a second before-paint
    // render AFTER authority and monitor commit; never grant authority by
    // render-ref write. Late/terminal monitor rows need the same publication.
    if(readyContext?.owner!==owner||readyContext.snapshot!==snapshot)publishCommittedContext({owner,snapshot});
  });
  useLayoutEffect(()=>{
    const controller=createActivityCancellationController({readCommittedContext:()=>read(),
      request:(path,body)=>committed.current.request(path,body),
      refresh:id=>{const value=committed.current;return value.refresh?value.refresh(id):value.service.refresh(id);},
      onState:value=>{const current=read();if(current)setNotice({owner:current.owner,value});}
    });controllerSlot.current=controller;
    return()=>{if(controllerSlot.current===controller)controllerSlot.current=null;committed.current=null;controller.dispose();};
  },[]);

  function canReadCapabilities(expectedOwner){
    const current=read(expectedOwner);
    return !!current&&current.snapshot.jobs?.some(job=>job&&['submitting','queued','running'].includes(job.status)&&(current.workspace.owner===current.actorId||job.userId===current.actorId))===true;
  }

  function readCapabilities(expectedOwner){
    const current=read(expectedOwner),value=committed.current;
    if(!current)return Promise.resolve(false);
    if(!canReadCapabilities(expectedOwner))return Promise.resolve(false);
    const existing=configFlight.current;
    if(existing?.owner===expectedOwner&&!existing.controller.signal.aborted)return existing.promise;
    existing?.controller.abort();
    const controller=new AbortController(),capturedOwner=expectedOwner,capturedMetadata=value.metadataOwner;
    const flight={owner:capturedOwner,controller,promise:null};configFlight.current=flight;
    // A deliberate reread cannot silently fall back to older support metadata.
    if(config.current?.metadataOwner===capturedMetadata)config.current=null;
    setConfigNotice({metadataOwner:capturedMetadata,status:'loading'});
    flight.promise=Promise.resolve().then(()=>{
      if(!read(capturedOwner)||controller.signal.aborted)return null;
      return value.request('/alphafold/config',undefined,{signal:controller.signal});
    }).then(value=>{
      if(controller.signal.aborted||!read(capturedOwner))return false;
      if(!validConfig(value))throw Error('AF3 cancellation metadata is invalid or incomplete.');
      config.current={metadataOwner:capturedMetadata,value:structuredClone(value)};
      setConfigNotice({metadataOwner:capturedMetadata,status:'ready'});
      return true;
    }).catch(error=>{
      if(!controller.signal.aborted&&read(capturedOwner))setConfigNotice({metadataOwner:capturedMetadata,status:'unavailable',message:error?.message||'AF3 cancellation metadata unavailable.'});
      return false;
    }).finally(()=>{if(configFlight.current===flight)configFlight.current=null;});
    return flight.promise;
  }

  // Explicit opening or explicit metadata button only; no monitor/permission poll.
  useEffect(()=>{
    if(enabled)void readCapabilities(owner);
    return()=>{const flight=configFlight.current;if(flight?.owner===owner)flight.controller.abort();};
  },[enabled]);

  const controls=useMemo(()=>({
    canCancel:selection=>!!read(owner)&&controllerSlot.current?.capability(selection).allowed===true,
    requestCancellation:selection=>{
      if(!read(owner)||!controllerSlot.current)return Promise.resolve({issued:false,adopted:false});
      return controllerSlot.current.cancel(selection);
    },
    readCapabilities:()=>readCapabilities(owner),
    canReadCapabilities:()=>canReadCapabilities(owner),
    cancellationState:selection=>read(owner)?controllerSlot.current?.reconciliation(selection)??null:null
  }),[owner]);
  return {...controls,status:read(owner)?notice?.owner===owner?notice.value:controllerSlot.current?.reconciliation()??null:null,
    configStatus:configNotice?.metadataOwner===metadataOwner?configNotice:{status:'unavailable'}};
}
