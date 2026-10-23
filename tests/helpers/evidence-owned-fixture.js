import {createEvidenceResourceLedger} from '../../shared/evidence-resource-ledger.js';
import {createEvidencePayloadOwnership} from '../../src/evidence-payload-ownership.js';
export const zeroResource={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
export function ownedFixture(){
 const sessionToken={};let live=true;
 const ledger=createEvidenceResourceLedger({actorId:'actor',sessionToken,isCurrent:()=>live,capacity:{...zeroResource,readers:2,retainedBytes:4000,rowSlots:400},foregroundReserve:zeroResource});
 const scope={ledger,actorId:'actor',sessionToken,isCurrent:()=>live};
 function fund(id){
  const snapshot=Object.freeze({id,tracks:Object.freeze([{id:'source',features:Object.freeze([{id:'record',start:0,end:1}])}])});
  const ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zeroResource,readers:1,retainedBytes:100,rowSlots:1}});
  const pin=ticket.retain({token:snapshot,cost:{...zeroResource,retainedBytes:100,rowSlots:1}});
  const ownership=createEvidencePayloadOwnership({...scope,pin});ticket.finish();ticket.release();return {snapshot,ownership};
 }
 return {...scope,fund,retire(){live=false;ledger.dispose();}};
}
