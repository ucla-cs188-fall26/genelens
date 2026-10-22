import {replay,applyAction,inverseAction,reverseComplement} from './model.js';
import {undoSource} from './retained-undo.js';

const DNA=/^[ACGTRYSWKMBDHVN]*$/;
const unavailable=()=>({status:'unavailable',reason:'Exact recorded edit evidence is unavailable for this history entry.'});
function freeze(value){if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}

/** On-demand presentation from a canonical history prefix, not an optimistic
 * descriptor or a mutation/ACK capability. Caller owns current document scope.
 * Historical draft generation/mapping IDs are deliberately never fabricated. */
export function canonicalHistoryEdit({initial,events,eventId,strand='+'}={}){
 try{
  if(!initial||!Array.isArray(events)||typeof eventId!=='string'||!eventId||!['+','-'].includes(strand))return unavailable();
  const matches=events.flatMap((event,index)=>event?.id===eventId?[index]:[]);
  if(matches.length!==1)return unavailable();
  const index=matches[0],event=events[index],payload=event.payload;
  if(event.type!=='edit'||!payload||!Number.isSafeInteger(payload.start)||!Number.isSafeInteger(payload.end)||payload.start<0||payload.end<payload.start||typeof payload.sequence!=='string'||!DNA.test(payload.sequence))return unavailable();
  const prefix=events.slice(0,index),ids=prefix.map(value=>value?.id);
  if(ids.some(id=>typeof id!=='string'||!id)||new Set(ids).size!==ids.length)return unavailable();
  const before=replay(initial,prefix),source=undoSource(before);
  if(typeof before.sequence!=='string'||before.sequence.length>100000||!DNA.test(before.sequence)||payload.end>before.sequence.length||!Number.isSafeInteger(source.start)||source.start<0||!Number.isSafeInteger(source.start+before.sequence.length))return unavailable();
  const inverse=inverseAction(before,event),removed=before.sequence.slice(payload.start,payload.end);
  if(inverse?.type!=='edit'||inverse.payload.sequence!==removed)return unavailable();
  if(event.inverse&&(event.inverse.type!=='edit'||event.inverse.payload?.start!==inverse.payload.start||event.inverse.payload?.end!==inverse.payload.end||event.inverse.payload?.sequence!==removed))return unavailable();
  const after=applyAction(before,event);
  if(after.sequence!==before.sequence.slice(0,payload.start)+payload.sequence+before.sequence.slice(payload.end)||!Number.isSafeInteger(source.start+after.sequence.length))return unavailable();
  const left=before.sequence.slice(Math.max(0,payload.start-16),payload.start),right=before.sequence.slice(payload.end,payload.end+16);
  const display=value=>strand==='-'?reverseComplement(value):value;
  const context={left:strand==='-'?display(right):left,right:strand==='-'?display(left):right};
  return freeze({schema:'biolens-canonical-history-edit/1',status:'ready',operationId:event.id,revision:Number.isSafeInteger(event.revision)&&event.revision>=0?event.revision:null,
   source:structuredClone(source),strand,recordedStrand:['+','-'].includes(payload.strand)?payload.strand:null,persistence:'recorded-event',inverseEvidence:event.inverse?'verified-recorded-inverse':'reconstructed-from-prefix',
   counts:{removed:removed.length,inserted:payload.sequence.length,delta:payload.sequence.length-removed.length},
   before:{...context,changed:display(removed),workingInterval:{start:source.start+payload.start,end:source.start+payload.end}},
   after:{...context,changed:display(payload.sequence),workingInterval:{start:source.start+payload.start,end:source.start+payload.start+payload.sequence.length}}});
 }catch{return unavailable();}
}
