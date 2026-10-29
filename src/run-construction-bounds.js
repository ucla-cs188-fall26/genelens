import {jsonConstructionWork} from '../shared/json-construction-work.js';
import {createProjectionWorkScope} from '../shared/projection-work.js';

// Accounting only. Authority remains in native decode/typed constructors.
// Called inside their existing admitted freeze traversal: no second key scan,
// serialization, string scan, payload copy or caller-facing proof registration.
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Original run construction accounting exceeds capacity.'),{name:'ResourceLimitError'});return value;};
export function runConstructionFrame(value,keys,parent,member){
 const bounds=member?{objects:0,arrays:0,scalars:0,stringUnits:0,totalOwnKeys:0,totalOwnKeyUnits:0,maxOwnStringKeys:0,maxOwnKeyUnits:0,maxDepth:0}:parent?.bounds;
 const frame={value,keys,index:0,bounds,depth:member?1:(parent?.depth??0)+1,keyUnits:0,member};
 if(bounds){bounds[Array.isArray(value)?'arrays':'objects']++;bounds.totalOwnKeys=integer(bounds.totalOwnKeys+keys.length);bounds.maxOwnStringKeys=Math.max(bounds.maxOwnStringKeys,keys.length);bounds.maxDepth=Math.max(bounds.maxDepth,frame.depth);}
 return frame;
}
export function runConstructionField(frame,key,value){
 const counts=frame.bounds;if(!counts)return;
 const units=typeof key==='string'?key.length:0;frame.keyUnits=integer(frame.keyUnits+units);counts.totalOwnKeyUnits=integer(counts.totalOwnKeyUnits+units);
 if(Array.isArray(frame.value)&&key==='length')return;
 if(!Array.isArray(frame.value))counts.stringUnits=integer(counts.stringUnits+units);
 if(value===null||typeof value!=='object'){counts.scalars++;if(typeof value==='string')counts.stringUnits=integer(counts.stringUnits+value.length);}
}
export function finishRunConstructionFrame(frame){
 if(!frame.bounds)return null;const counts=frame.bounds;counts.maxOwnKeyUnits=Math.max(counts.maxOwnKeyUnits,frame.keyUnits);
 if(!frame.member)return null;
 return Object.freeze({...counts,bytes:integer(6*(counts.stringUnits+counts.totalOwnKeyUnits)+32*counts.scalars+2*(counts.objects+counts.arrays+counts.totalOwnKeys)+32)});
}
// A new row assembled by the actual trusted typed ACK constructor adds only
// its shallow original reducer wrapper to that already admitted native body.
export function typedRunConstructionBounds(shape){
 const output={};for(const key of ['bytes','objects','arrays','scalars','stringUnits','totalOwnKeys','totalOwnKeyUnits','maxOwnStringKeys','maxOwnKeyUnits'])output[key]=integer(2*shape[key]+256);output.maxDepth=integer(shape.maxDepth+4);return Object.freeze(output);
}
export async function refineRunConstructionCounts(value,bounds,{ledger,signal,isCurrent,schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048}){
 const ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:integer(32*bounds.totalOwnKeys+2*bounds.totalOwnKeyUnits+256*bounds.maxDepth+2048),retainedBytes:0,rowSlots:integer(4*bounds.totalOwnKeys+8*bounds.maxDepth+32),keySlots:integer(bounds.totalOwnKeys+32)}});
 let work;const abort=()=>new DOMException('Original run construction owner retired.','AbortError');
 const check=()=>{if(signal?.aborted||isCurrent()!==true)throw abort();};
 async function wait(promise){check();if(!signal)return promise;return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});Promise.resolve(promise).then(value=>{signal.removeEventListener('abort',stop);try{check();resolve(value);}catch(error){reject(error);}},error=>{signal.removeEventListener('abort',stop);reject(error);});});}
 try{await wait(ticket.ready);check();work=jsonConstructionWork(value,createProjectionWorkScope({workQuantum,isCurrent:()=>!signal?.aborted&&isCurrent()===true}));for(;;){const next=work.next();if(next.done){check();return next.value;}await wait(schedule(next.value));}}
 finally{work?.return();work=null;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
}
