import {readOwnedCanonicalTranscriptParts} from './owned-canonical-transcript-parts.js';
import {assertCanonicalConstructionEnvironment} from './owned-workspace-canonical-catalogue.js';
import {createEvidencePayloadOwnership,isEvidencePayloadOwnership} from './evidence-payload-ownership.js';
import {createProjectionWorkScope} from '../shared/projection-work.js';
import {geneExonsWork} from '../shared/gene-annotation.js';

const abort=()=>new DOMException('Canonical transcript geometry retired.','AbortError');
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(status==='admitted'||status==='retiring')ticket.finish();}
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Transcript geometry accounting exceeds safe integer capacity.'),{name:'ResourceLimitError'});return value;};
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}

/** Complete intersecting aliases, separate from the full original part source.
 * The renderer's original box limit is a later presentation decision. */
export async function prepareOwnedCanonicalTranscriptGeometry(parts,{scope,min,max,includeGeneExonCounts=false,isCurrent,signal,schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048}={}){
 if(!Number.isFinite(min)||!Number.isFinite(max)||typeof isCurrent!=='function'||typeof schedule!=='function'||!Number.isSafeInteger(workQuantum)||workQuantum<1||workQuantum>2048)throw TypeError('Captured transcript viewport and bounded scheduler required.');
 if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native geometry cancellation signal required.');
 const input=readOwnedCanonicalTranscriptParts(parts,scope);if(!input)throw Object.assign(Error('Original owned transcript parts unavailable.'),{name:'UnpreparableInputError'});
 const controller=new AbortController();let support,ticket,pin,ownership,transferred=false,steps=0;
 const stop=()=>{if(signal?.aborted||support?.retirementSignal.aborted)controller.abort();};signal?.addEventListener('abort',stop);if(signal?.aborted)stop();
 const current=()=>{assertCanonicalConstructionEnvironment();if(controller.signal.aborted||!support?.isCurrent())return false;const ready=isCurrent()===true;assertCanonicalConstructionEnvironment();return ready&&!controller.signal.aborted&&support.isCurrent();},check=()=>{if(!current()){controller.abort();throw abort();}};
 const step=async()=>{if(++steps>=workQuantum){steps=0;check();await wait(schedule(Object.freeze({phase:'transcript-geometry'})),controller.signal);check();}};
 try{support=await input.acquire({signal:controller.signal});support.retirementSignal.addEventListener('abort',stop);stop();check();
  const counts=input.counts,N=counts.parts,E=integer(counts.rawListEntries+counts.partUpperBound+counts.exonUpperBound+32),retainedBytes=integer(128*N+1024),retainedRows=integer(4*N+16);
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:integer(retainedBytes+1024*E+16*counts.sourceBytes+8*counts.coercionUnits),retainedBytes,rowSlots:integer(retainedRows+32*E),keySlots:integer(16*E+64)}});await wait(ticket.ready,controller.signal);check();
  const visible=[],geometry=[];for(let index=0;index<support.parts.length;index++){await step();const part=support.parts[index];if(part.end>min&&part.start<max){visible.push(part);geometry.push(support.segments[index]);}}
  let visibleExons=null;
  if(includeGeneExonCounts){const work=geneExonsWork(support.model,createProjectionWorkScope({workQuantum,isCurrent:()=>!controller.signal.aborted}));let exons;
   try{for(;;){check();const next=work.next();check();if(next.done){exons=next.value;break;}await wait(schedule(next.value),controller.signal);}}finally{work.return();}
   visibleExons=0;for(const exon of exons){await step();if(exon.end>min&&exon.start<max)visibleExons=Math.min(128,visibleExons+1);}
  }
  Object.freeze(visible);Object.freeze(geometry);check();const output=Object.freeze({parts:visible,geometryParts:geometry,visibleExons});pin=ticket.retain({token:output,cost:{readers:0,transientBytes:0,retainedBytes,rowSlots:retainedRows,keySlots:0}});ownership=createEvidencePayloadOwnership({...scope,pin});pin=null;finish(ticket);ticket=null;
  let released=false;const heldSupport=support,heldOwnership=ownership;
  const result=Object.freeze({...output,model:support.model,isCurrent(){let ready=false;try{ready=!released&&current()&&isEvidencePayloadOwnership(heldOwnership,scope);}catch{}if(!ready)controller.abort();return ready;},release(){if(released)return;released=true;controller.abort();signal?.removeEventListener('abort',stop);heldSupport.retirementSignal.removeEventListener('abort',stop);heldOwnership.release();heldSupport.release();}});if(!result.isCurrent()){result.release();throw abort();}transferred=true;return result;
 }finally{pin?.release();finish(ticket);if(!transferred){signal?.removeEventListener('abort',stop);support?.retirementSignal.removeEventListener('abort',stop);ownership?.release();support?.release();}}
}
