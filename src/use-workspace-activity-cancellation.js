import {useMemo,useRef,useLayoutEffect,useEffect,useState,useSyncExternalStore} from 'react';
import {api} from './api.js';
import {workspaceJobs} from './use-workspace-jobs.js';
import {workspaceFieldStore} from './workspace-field-owner.js';
import {activityCancellationCapability} from '../shared/activity-cancellation-capability.js';
import {createActivityCancellationController} from './activity-cancellation-controller.js';

const empty=Object.freeze({models:[],jobs:[],similarity:[],computations:[]});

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

  function read(expectedOwner){
    try{
      const value=committed.current;
      if(!value||!value.enabled||expectedOwner!==undefined&&value.owner!==expectedOwner||value.readOnly||!value.mutationsAllowed||value.isCurrent?.()!==true)return null;
      if(!workspaceFieldStore.actorAvailable(value.actorId)||workspaceFieldStore.actorVersion()!==value.actorEpoch)return null;
      const actual=value.readCurrent?.(),currentWork=actual?.work;
      if(actual?.authPhase!=='verified'||actual.actorId!==value.actorId||actual.sessionToken!==value.sessionToken||actual.historyIndex!==null||currentWork?.id!==value.workspaceId)return null;
      if(!Array.isArray(currentWork.members)||!currentWork.members.includes(value.actorId)||currentWork.owner!==value.actorId&&currentWork.roles?.[value.actorId]==='viewer')return null;
      return {owner:value.owner,session:value.sessionToken,actorId:value.actorId,actorEpoch:value.actorEpoch,actorAvailable:true,
        readOnly:false,mutationsAllowed:true,workspace:currentWork,snapshot:value.snapshot,
        af3Config:config.current?.metadataOwner===value.metadataOwner?config.current.value:null};
    }catch{return null;}
  }

  useLayoutEffect(()=>{
    committed.current={owner,metadataOwner,enabled,workspaceId,actorId,actorEpoch,sessionToken,readOnly,mutationsAllowed,readCurrent,isCurrent,snapshot,request,refresh,service};
    if(configFlight.current&&configFlight.current.owner!==owner)configFlight.current.controller.abort();
  });
  useLayoutEffect(()=>{
    const controller=createActivityCancellationController({readCommittedContext:()=>read(),
      request:(path,body)=>committed.current.request(path,body),
      refresh:id=>{const value=committed.current;return value.refresh?value.refresh(id):value.service.refresh(id);},
      onState:value=>{const current=read();if(current)setNotice({owner:current.owner,value});}
    });controllerSlot.current=controller;
    return()=>{if(controllerSlot.current===controller)controllerSlot.current=null;committed.current=null;controller.dispose();};
  },[]);

  // Only an explicit opening admits config metadata. Monitor/permission changes
  // do not refetch; a new relevant job or newly granted permission needs reopen.
  useEffect(()=>{
    if(!enabled)return;
    const current=read(owner);
    if(!current)return;
    const relevant=current.snapshot.jobs?.some(job=>job&&['submitting','queued','running'].includes(job.status)&&(current.workspace.owner===actorId||job.userId===actorId));
    if(!relevant)return;
    const controller=new AbortController(),capturedOwner=owner,capturedMetadata=metadataOwner;
    const flight={owner:capturedOwner,controller};configFlight.current=flight;
    setConfigNotice({metadataOwner:capturedMetadata,status:'loading'});
    Promise.resolve().then(()=>{
      if(!read(capturedOwner)||controller.signal.aborted)return null;
      return request('/alphafold/config',undefined,{signal:controller.signal});
    }).then(value=>{
      if(!value||controller.signal.aborted||!read(capturedOwner))return;
      if(typeof value!=='object'||Array.isArray(value))throw Error('AF3 cancellation metadata is invalid.');
      config.current={metadataOwner:capturedMetadata,value:structuredClone(value)};
      setConfigNotice({metadataOwner:capturedMetadata,status:'ready'});
    }).catch(error=>{
      if(!controller.signal.aborted&&read(capturedOwner))setConfigNotice({metadataOwner:capturedMetadata,status:'unavailable',message:error?.message||'AF3 cancellation metadata unavailable.'});
    }).finally(()=>{if(configFlight.current===flight)configFlight.current=null;});
    return()=>controller.abort();
  },[enabled]);

  const controls=useMemo(()=>({
    canCancel:selection=>{const current=read(owner);return !!current&&activityCancellationCapability({...current,selection}).allowed;},
    requestCancellation:selection=>{
      if(!read(owner)||!controllerSlot.current)return Promise.resolve({issued:false,adopted:false});
      return controllerSlot.current.cancel(selection);
    }
  }),[owner]);
  return {...controls,status:notice?.owner===owner&&read(owner)?notice.value:null,
    configStatus:configNotice?.metadataOwner===metadataOwner?configNotice:{status:'unavailable'}};
}
