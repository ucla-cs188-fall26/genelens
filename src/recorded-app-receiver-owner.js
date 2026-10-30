// Actor/session registry only. Every receipt separately validates its actual
// typed workspace source; this metadata guard cannot authorize a payload.
export function createRecordedAppReceiverOwner({actorId,session,authRef,statusRef}){
 let retired=false;
 const isCurrent=()=>{if(retired)return false;if(!actorId||authRef.current!==session||session?.phase!=='verified'||session.userId!==actorId||statusRef.current?.userId!==actorId){retired=true;return false;}return true;};
 return Object.freeze({isCurrent});
}
