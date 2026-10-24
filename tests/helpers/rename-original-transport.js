import {createWorkspaceTransport} from '../../src/workspace-transport.js';
import {createPendingActionIdentities} from '../../shared/pending-action-identities.js';
import * as recoveryJournal from '../../src/recovery-journal.js';

// Actual action queue/journal/api and canonical accept run. Only HTTP and
// irrelevant presentation setters are controlled; no real server is contacted.
export function renameOriginalTransport({workRef,statusIdentity,actorId,gate}){
 const priorFetch=globalThis.fetch,priorStorage=globalThis.localStorage,storage=new Map(),requests=[],faults={read:false,write:false};
 globalThis.localStorage={get length(){if(faults.read)throw new Error('SIMULATED unavailable recovery storage');return storage.size;},key:index=>[...storage.keys()][index]??null,getItem:key=>storage.get(key)??null,setItem:(key,value)=>{if(faults.write)throw new Error('SIMULATED full local storage');storage.set(key,String(value));},removeItem:key=>storage.delete(key)};
 globalThis.fetch=async(url,options)=>{
  const request=JSON.parse(options.body);requests.push({url,request});await gate.promise;
  const event={...request,revision:workRef.current.revision+1,userId:actorId,time:1700000000000};
  return new Response(JSON.stringify({revision:event.revision,event}),{status:200,headers:{'Content-Type':'application/json'}});
 };
 const input={user:{id:actorId},historyIndex:null,readCommittedHistory:()=>null,browsingReference:false,workRef,statusIdentity,workingTargets:{current:new Map()},loadGeneration:{current:0},navigationPreviewRef:{current:null},viewTimer:{current:null},gestureSamples:{current:[]},viewDirty:{current:false},viewRef:{current:workRef.current.state.view},submittedActions:{current:createPendingActionIdentities()},queue:{current:Promise.resolve()},recoveryRetry:{current:null},fail(){}};
 for(const key of ['invalidateModalOwner','setRange','setLensOpen','setSelected','setRecoveryCount','setNavigationPreview','setLocalBrowse','setFollowing','setStream','setPanel','setHover','setPropertiesOpen','setAdvancedEditing','setContextMenu','setInteractionMode','setLocalDraft','setWork','setView','setPresentation','setPendingActions','setModal'])input[key]=()=>{};
 const transport=createWorkspaceTransport(input);
 return {...transport,requests,recoveryJournal,faults,restore(){globalThis.fetch=priorFetch;if(priorStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=priorStorage;}};
}
