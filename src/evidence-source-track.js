import {estimateEvidenceProjection} from '../shared/evidence-projection-policy.js';
import {mergeEvidenceTiles} from '../shared/evidence-viewport.js';
import {awaitEvidenceOwnership} from '../shared/evidence-progress-wire.js';
import {createEvidencePayloadOwnership,createEvidenceCompositeOwnership} from './evidence-payload-ownership.js';
const abort=()=>new DOMException('Evidence source retired.','AbortError');
const finish=ticket=>{if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(status==='admitted'||status==='retiring')ticket.finish();};
/** Original full raw-tile merge, separately admitted from viewport clipping.
 * Synchronous physical preholds precede the grant wait; no view signal is used. */
export async function prepareEvidenceSourceTrack({scope,intent,tiles,inputs,intentUnits,sourceEnd,priority,signal,isCurrent,immutable,controlOwnership}){
 const control=controlOwnership.retain(),held=[];let ticket,derived,ownership,transferred=false;
 try{
  for(const input of inputs)if(input)held.push(input.ownership.retain());
  const estimate=estimateEvidenceProjection({scope,inputs,intentUnits,aliasCount:2,binCount:128});
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority,reservation:estimate.reservation});
  await awaitEvidenceOwnership(ticket.ready,signal);if(signal.aborted||!isCurrent())throw abort();
  let start=Infinity,end=-Infinity;for(const tile of tiles){start=Math.min(start,tile.start);end=Math.max(end,tile.end);}
  const track=immutable(mergeEvidenceTiles(intent,tiles,inputs.map(input=>input?.data),{start,end,sourceEnd}));
  derived=createEvidencePayloadOwnership({...scope,pin:ticket.retainPhysical({token:track,cost:estimate.retainedCost})});
  ownership=createEvidenceCompositeOwnership([...held,derived,control],scope);
  if(signal.aborted||!isCurrent()||track.versionStatus==='conflicting')throw abort();
  transferred=true;return {track,ownership,counts:estimate.counts};
 }finally{inputs=null;controlOwnership=null;finish(ticket);derived?.release();for(const handle of held)handle.release();if(!transferred)ownership?.release();control.release();}
}


// A definite source-version boundary, not content equality or missing-version
// inference. Same-version incremental wire roots may keep prior observations.
export function evidenceSourceVersionConflict(previous,incoming){
 const version=value=>typeof value==='string'&&value.length&&value!=='not supplied'?value:null;
 const known=metadata=>{if(!metadata||metadata.versionStatus==='unverified')return null;return version(metadata.sourceVersion)||null;};
 if(incoming?.versionStatus==='conflicting')return true;
 let first=version(incoming?.sourceVersion);
 for(const value of incoming?.sourceVersions??[]){const next=version(value);if(!next)continue;if(first&&first!==next)return true;first=next;}
 const before=known(previous);return !!before&&!!first&&before!==first;
}
