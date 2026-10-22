import {declaredSourceVersion} from './local-layer-state.js';
const fields=state=>state&&[state.genome,state.chrom,state.start,state.sequence,state.reference,state.sequenceRevision?.id,declaredSourceVersion(state)];
/** Canonical source guard; view-only receipts may advance without revoking a
 * pending presentation intent. Source-event ABA never revives the old intent. */
export function createSettingsSourceGuard(work){
 const expected=fields(work?.state),workspace=work?.id,revision=work?.revision;
 const prefix=Number.isInteger(revision)&&revision>=0&&Array.isArray(work?.events)&&work.events.length>=revision?Array.from({length:revision},(_,index)=>work.events[index]?.id):null;
 const complete=prefix!==null&&prefix.every(id=>typeof id==='string'&&id.length>0);
 return current=>{
  try{
   const actual=fields(current?.state);
   return complete&&!!expected&&!!actual&&current.id===workspace&&Number.isInteger(current.revision)&&current.revision>=revision&&Array.isArray(current.events)&&current.events.length>=current.revision&&prefix.every((id,index)=>current.events[index]?.id===id)&&actual.every((value,index)=>Object.is(value,expected[index]))&&!Array.from(current.events.slice(revision)).some(event=>!event||typeof event.id!=='string'||typeof event.type!=='string'||['edit','batch','load','restore'].includes(event.type));
  }catch{return false;}
 };
}
