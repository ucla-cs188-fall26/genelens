const retired=()=>new DOMException('Evidence payload owner retired.','AbortError');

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
  return Object.freeze({
   retain(){if(released)throw retired();return fork();},
   release(){if(released)return;released=true;if(--references===0)pin.release();}
  });
 }
 return fork();
}
