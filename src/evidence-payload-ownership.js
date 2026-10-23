const retired=()=>new DOMException('Evidence payload owner retired.','AbortError');
const owners=new WeakMap();

export function isEvidencePayloadOwnership(handle,scope={}){
 try{const {ledger,actorId,sessionToken}=scope,owner=owners.get(handle);return !!owner&&owner.ledger===ledger&&owner.actorId===actorId&&owner.sessionToken===sessionToken&&owner.live()&&ledger.owns({actorId,sessionToken})===true;}catch{return false;}
}

// Private sidecar only: never attached to or serialized with scientific DTOs.
// One captured ledger pin is held until every independently owned fork releases.
export function createEvidencePayloadOwnership({pin,ledger,actorId,sessionToken}={}){
 if(!pin||typeof pin.release!=='function'||typeof ledger?.owns!=='function')throw TypeError('Captured evidence payload pin and ledger required.');
 const scope=Object.freeze({actorId,sessionToken});
 const current=()=>ledger.owns(scope)===true;
 if(!current())throw retired();
 let references=0;
 function fork(){
  if(!current())throw retired();
  references++;let released=false;
  const handle=Object.freeze({
   retain(){if(released)throw retired();return fork();},
   release(){if(released)return;released=true;if(--references===0)pin.release();}
  });
  owners.set(handle,{ledger,actorId,sessionToken,live:()=>!released});return handle;
 }
 return fork();
}
