// Cleanup mechanism only: no source identity, registration or admission. Callers
// supply their already admitted payload and exact existing ownership cleanup.
export function releasablePayloadHandle(payload,metadata,isCurrent,cleanup){
 const output={...metadata,isCurrent:()=>payload!==null&&isCurrent?.()===true,release(){
  if(payload===null)return;payload=null;isCurrent=null;const release=cleanup;cleanup=null;release();
 }};
 for(const field of Object.keys(payload))Object.defineProperty(output,field,{enumerable:true,get:()=>payload===null?null:payload[field]});
 return Object.freeze(output);
}
