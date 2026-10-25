const own=(value,key)=>{if(!value||typeof value!=='object')return undefined;const descriptor=Object.getOwnPropertyDescriptor(value,key);return descriptor&&Object.hasOwn(descriptor,'value')?descriptor.value:undefined;};

// The server stores member IDs; its public workspace DTO projects public users.
// This is client context checking, not a replacement for server authorization.
export function workspaceHasMember(workspace,actorId){
 if(typeof actorId!=='string'||!actorId)return false;
 const members=own(workspace,'members');if(!Array.isArray(members))return false;
 for(let index=0;index<members.length;index++){
  const member=own(members,String(index));
  if((typeof member==='string'?member:own(member,'id'))===actorId)return true;
 }
 return false;
}
