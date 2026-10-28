import {ownedWorkspaceActionProtocol} from '../shared/owned-workspace-action-protocol.js';
export const SAVED_WORKSPACE_UNAVAILABLE='Saved workspace is not available yet. Retry reading the saved workspace.';
/** Request authority is refreshed from the canonical session and both memberships. */
export function createWorkspaceDurableReads({session,getDatabase,getDescriptor,listDescriptors,readWorkspace,data}){
  function capture(req,id){const auth=session(req);return auth?{token:auth.token,userId:auth.userId,id}:null;}
  function authority(req,owner){
    const auth=session(req);if(!owner||!auth||auth.token!==owner.token||auth.userId!==owner.userId)return 401;
    const live=getDatabase().workspaces[owner.id];if(!live?.members.includes(owner.userId))return 404;
    return 200;
  }
  function admitted(req,owner,descriptor){return authority(req,owner)===200&&descriptor?.memberIds.includes(owner.userId);}
  function finalStatus(req,result){
    if(!result.owner)return result.status;
    const status=authority(req,result.owner);if(status!==200)return status;
    if(result.status!==200)return result.status;
    return getDescriptor(result.owner.id)===result.descriptor&&admitted(req,result.owner,result.descriptor)?200:503;
  }
  async function observe(req,id,{signal,project=data}={}){
    const owner=capture(req,id),status=authority(req,owner);if(status!==200)return {status,owner};
    if(!admitted(req,owner,getDescriptor(id)))return {status:503,owner};
    let result;try{result=await readWorkspace(id,{signal,isCurrent:()=>admitted(req,owner,getDescriptor(id))});}catch{return {status:authority(req,owner)===200?503:authority(req,owner),owner};}
    const current=authority(req,owner);if(current!==200)return {status:current,owner};
    if(result.status!=='ready'||getDescriptor(id)!==result.descriptor||!admitted(req,owner,result.descriptor))return {status:503,owner};
    return {status:200,workspace:project(result.workspace),descriptor:result.descriptor,owner};
  }
  async function httpObservation(req,res,id,options={}){
    const controller=new AbortController(),abort=()=>controller.abort(),closed=()=>{if(!res.writableFinished)abort();};
    req.on?.('aborted',abort);res.on?.('close',closed);
    try{if(req.aborted||res.destroyed)abort();return await observe(req,id,{...options,signal:controller.signal});}
    finally{req.off?.('aborted',abort);res.off?.('close',closed);}
  }
  function list(req){
    const auth=session(req);if(!auth)return null;
    return listDescriptors().filter(descriptor=>getDatabase().workspaces[descriptor.summary.id]?.members.includes(auth.userId)&&descriptor.memberIds.includes(auth.userId)).map(descriptor=>({...descriptor.summary})).sort((a,b)=>b.updatedAt-a.updatedAt);
  }
  async function detail(req,res){
    const result=await httpObservation(req,res,req.params.id);if(res.destroyed||res.writableEnded)return;
    const status=finalStatus(req,result);
    if(status===200)return sendWorkspaceJSON(res,result.workspace);
    if(status===503)res.setHeader?.('Retry-After','1');
    res.status(status);return sendWorkspaceJSON(res,{error:status===503?SAVED_WORKSPACE_UNAVAILABLE:status===401?'Sign in to open this workspace.':'Workspace not found.'});
  }
  async function event(req,res){
    // JSON string identity preserves every originally accepted UTF16 event ID,
    // including lone surrogates which a direct URLSearchParams value replaces.
    let identity,parentRevision;
    try{const text=req.query?.identity,parent=req.query?.parentRevision;if(text!==undefined&&typeof text!=='string'||typeof parent!=='string'||! /^(?:0|[1-9]\d*)$/.test(parent))throw Error();identity=text===undefined?undefined:JSON.parse(text);parentRevision=Number(parent);if(identity!==undefined&&(typeof identity!=='string'||!identity||identity.length>80)||!Number.isSafeInteger(parentRevision)||parentRevision<0||parentRevision>=Number.MAX_SAFE_INTEGER)throw Error();}
    catch{return sendActionAckJSON(res.status(400),{error:'A canonical event identity and parent revision are required.'});}
    const result=await httpObservation(req,res,req.params.id,{project:w=>{const value=Array.isArray(w.events)?w.events.find(item=>identity===undefined?item.revision===parentRevision+1:item.id===identity):null;return value?{event:value,revision:value.revision,...(ownedWorkspaceActionProtocol(value.type)?.mode==='workspace'?{workspace:data(w)}:{})}:null;}});
    if(res.destroyed||res.writableEnded)return;
    const status=finalStatus(req,result);
    if(status!==200){if(status===503)res.setHeader?.('Retry-After','1');return sendActionAckJSON(res.status(status),{error:status===503?SAVED_WORKSPACE_UNAVAILABLE:status===401?'Sign in to open this workspace.':'Workspace not found.'});}
    if(!result.workspace)return sendActionAckJSON(res.status(404),{error:'Saved workspace event not found.'});
    if(result.workspace.revision!==parentRevision+1)return sendActionAckJSON(res.status(409),{error:'Saved event does not follow the requested source parent.'});
    return sendActionAckJSON(res,result.workspace);
  }
  async function error(req,res,status,message,{conflictId}={}){
    const result=await httpObservation(req,res,req.params.id);if(res.destroyed||res.writableEnded)return;
    const body={error:message};if(finalStatus(req,result)===200){body.workspace=result.workspace;const conflict=conflictId?result.workspace.conflicts?.find(item=>item.id===conflictId):null;if(conflict)body.conflict=conflict;}
    res.status(status);return body.workspace?sendWorkspaceJSON(res,body):res.json(body);
  }
  async function invitation(req,res){
    const result=await httpObservation(req,res,req.params.id,{project:w=>({owner:w.owner,invite:w.invite||null,role:w.inviteRole==='viewer'?'viewer':'editor'})});
    if(res.destroyed||res.writableEnded)return;
    const status=finalStatus(req,result);
    if(status!==200)return res.status(status).json({error:status===503?SAVED_WORKSPACE_UNAVAILABLE:'Workspace invitation is unavailable.'});
    if(result.workspace.owner!==result.owner.userId||getDatabase().workspaces[result.owner.id]?.owner!==result.owner.userId)return res.status(403).json({error:'Only the owner can read invitations.'});
    return res.json({invite:result.workspace.invite,role:result.workspace.role});
  }
  return {capture,authority,admitted,observe,list,detail,event,error,invitation};
}
import {sendWorkspaceJSON,sendActionAckJSON} from './workspace-json-publication.js';
