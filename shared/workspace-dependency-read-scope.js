import {workspaceHasMember} from './workspace-membership.js';

const workspace=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value);

// Client request context only. Every contextual endpoint still checks canonical
// server session/membership; this capability grants no editing or source authority.
export function createWorkspaceDependencyReadScope({authority,workspaceId,historyIndex,generation,workRef,historyRef,generationRef,authRef,statusRef}={}){
 const actorId=authority?.actorId,sessionToken=authority?.sessionToken,readAuthority=authority?.isCurrent;
 const plainRef=ref=>{if(!ref||typeof ref!=='object')return false;const descriptor=Object.getOwnPropertyDescriptor(ref,'current');return !!descriptor&&Object.hasOwn(descriptor,'value');};
 if(!workspace(workspaceId)||typeof actorId!=='string'||!actorId||!sessionToken||typeof sessionToken!=='object'||typeof readAuthority!=='function'||historyIndex!==null||!Number.isSafeInteger(generation)||generation<0||![workRef,historyRef,generationRef,authRef,statusRef].every(plainRef))return null;
 const auth=authRef.current;
 const verified=()=>authority.actorId===actorId&&authority.sessionToken===sessionToken&&authority.isCurrent===readAuthority&&readAuthority()===true;
 const member=work=>work?.id===workspaceId&&workspaceHasMember(work,actorId);
 const plainCurrent=work=>workRef.current===work&&member(work)&&historyRef.current?.historyIndex===null&&generationRef.current===generation&&authRef.current===auth&&auth?.phase==='verified'&&auth.userId===actorId&&statusRef.current?.userId===actorId&&authority.actorId===actorId&&authority.sessionToken===sessionToken&&authority.isCurrent===readAuthority;
 const isCurrent=()=>{
  try{
   if(!verified())return false;
   const work=workRef.current;
   // Actual App refs/JSON data only. No external callback runs after the final
   // membership/session/history/load checks, including reentrant retirement.
   return plainCurrent(work)&&verified()&&plainCurrent(work);
  }catch{return false;}
 };
 return isCurrent()?Object.freeze({workspaceId,isCurrent}):null;
}
