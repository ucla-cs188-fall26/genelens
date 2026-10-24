const workspace=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value);

// Client request context only. Every contextual endpoint still checks canonical
// server session/membership; this capability grants no editing or source authority.
export function createWorkspaceDependencyReadScope({authority,workspaceId,historyIndex,generation,readWork,readHistory,readGeneration}={}){
 const actorId=authority?.actorId,sessionToken=authority?.sessionToken,readAuthority=authority?.isCurrent;
 if(!workspace(workspaceId)||typeof actorId!=='string'||!actorId||!sessionToken||typeof sessionToken!=='object'||typeof readAuthority!=='function'||historyIndex!==null||!Number.isSafeInteger(generation)||generation<0||[readWork,readHistory,readGeneration].some(read=>typeof read!=='function'))return null;
 const verified=()=>authority.actorId===actorId&&authority.sessionToken===sessionToken&&authority.isCurrent===readAuthority&&readAuthority()===true;
 const member=work=>work?.id===workspaceId&&Array.isArray(work.members)&&work.members.includes(actorId);
 const isCurrent=()=>{
  try{
   if(!verified())return false;
   const first=readWork();
   if(!member(first)||readHistory()!==null||readGeneration()!==generation||!verified())return false;
   const second=readWork();
   return first===second&&member(second)&&readHistory()===null&&readGeneration()===generation&&verified()&&authority.actorId===actorId&&authority.sessionToken===sessionToken&&authority.isCurrent===readAuthority;
  }catch{return false;}
 };
 return isCurrent()?Object.freeze({workspaceId,isCurrent}):null;
}
