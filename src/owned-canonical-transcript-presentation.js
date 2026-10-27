import {readOwnedCanonicalCatalogue,assertCanonicalConstructionEnvironment} from './owned-workspace-canonical-catalogue.js';
import {prepareOwnedCanonicalTranscriptParts} from './owned-canonical-transcript-parts.js';
import {prepareOwnedCanonicalTranscriptGeometry} from './owned-canonical-transcript-geometry.js';
import {createEvidencePayloadOwnership,isEvidencePayloadOwnership} from './evidence-payload-ownership.js';
import {projectTranscriptContextModelsWork} from '../shared/transcript-context.js';
import {projectGeneStructureModelsWork} from './gene-structure-model-work.js';
import {transcriptSourceIdentity} from '../shared/transcript-display.js';
import {createProjectionWorkScope} from '../shared/projection-work.js';
import {automaticGateCurrent,AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';

const empty=Object.freeze([]),abort=()=>new DOMException('Canonical transcript presentation retired.','AbortError');
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Transcript presentation accounting exceeds safe integer capacity.'),{name:'ResourceLimitError'});return value;};
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(status==='admitted'||status==='retiring')ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}
async function run(work,{check,signal,schedule}){try{for(;;){check();const next=work.next();check();if(next.done)return next.value;await wait(schedule(next.value),signal);}}finally{work.return();}}

/** Real complete part/count coordinator. Only the original 2/6 scene display
 * limits apply; the source chooser, counts and selected full parts stay whole. */
export async function prepareOwnedCanonicalTranscriptPresentation(catalogue,{scope,min,max,center=(min+max)/2,geneView=false,selected,isCurrent,signal,onProgress=()=>{},schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048}={}){
 if(!Number.isFinite(min)||!Number.isFinite(max)||!Number.isFinite(center)||typeof isCurrent!=='function'||typeof onProgress!=='function'||typeof schedule!=='function'||!Number.isSafeInteger(workQuantum)||workQuantum<1||workQuantum>2048)throw TypeError('Captured canonical presentation viewport required.');
 if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native presentation cancellation signal required.');
 const input=readOwnedCanonicalCatalogue(catalogue,scope);if(!input)throw Object.assign(Error('Original owned canonical catalogue unavailable.'),{name:'UnpreparableInputError'});
 const controller=new AbortController();let support,ticket,pin,ownership,transferred=false,steps=0,released=false,models=empty,displayed=empty,counts=null;
 let members,keys,cache,geometries,heldParts,heldGeometry;
 const stop=()=>{if(signal?.aborted||support?.retirementSignal.aborted)controller.abort();};signal?.addEventListener('abort',stop);if(signal?.aborted)stop();
 const current=()=>{assertCanonicalConstructionEnvironment();if(released||controller.signal.aborted||!support?.isCurrent())return false;const ready=isCurrent()===true;assertCanonicalConstructionEnvironment();return ready&&!controller.signal.aborted&&support.isCurrent();},check=()=>{if(!current()){controller.abort();throw abort();}};
 const step=async phase=>{if(++steps>=workQuantum){steps=0;check();await wait(schedule(Object.freeze({phase})),controller.signal);check();}};
 const ready=()=>{let value=false;try{value=current()&&isEvidencePayloadOwnership(ownership,scope);}catch{}if(!value)controller.abort();return value;};
 const modelFor=record=>{if(!ready()||!record)return null;const candidate=members.has(record)?record:keys.get(transcriptSourceIdentity(record));return candidate&&automaticGateCurrent(candidate[AUTOMATIC_PRESENTATION_GATE])?candidate:null;};
 const sectionFor=model=>{const canonical=modelFor(model),geometry=canonical&&geometries.get(canonical);return geometry?.isCurrent()?Object.freeze({model:canonical,status:'ready',parts:geometry.parts,geometryParts:geometry.geometryParts,visibleExons:geometry.visibleExons}):Object.freeze({model:canonical??model,status:'pending',parts:empty,geometryParts:empty,visibleExons:null});};
 const fullPartsFor=record=>{const model=modelFor(record),parts=model&&cache.get(model);return parts?.isCurrent()?Object.freeze({model,status:'ready',parts:parts.parts}):Object.freeze({model,status:'pending',parts:empty});};
 let token,membership;
 const snapshot=()=>Object.freeze({token,status:counts?'ready':'pending',models,sourceModels:input.models,displayed,counts,sectionFor,fullPartsFor,currentModel:modelFor,currentPart(record){const model=modelFor(record),parts=model&&cache.get(model);return parts?.isCurrent()?parts.parts.find(part=>part===record||part.id===record.id&&part.start===record.start&&part.end===record.end&&part.sourceRecordKey===record.sourceRecordKey)??null:null;},isCurrent:ready,
  membership,
  release(){if(released)return;released=true;controller.abort();signal?.removeEventListener('abort',stop);support?.retirementSignal.removeEventListener('abort',stop);for(const geometry of heldGeometry)geometry.release();for(const parts of heldParts)parts.release();ownership.release();support.release();}
 });
 const publish=()=>{check();onProgress(snapshot());check();};
 try{support=await input.acquire({signal:controller.signal});support.retirementSignal.addEventListener('abort',stop);stop();check();const N=input.models.length,I=input.counts.identityUnits,retainedBytes=integer(2048*N+8*I+2048),retainedRows=integer(64*N+64);
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:integer(retainedBytes+16*I+16*input.counts.sourceBytes+8*input.counts.coercionUnits),retainedBytes,rowSlots:integer(retainedRows+64*N),keySlots:integer(32*N+64)}});await wait(ticket.ready,controller.signal);check();
  token=Object.freeze({});members=new Set();keys=new Map();cache=new Map();geometries=new Map();heldParts=new Set();heldGeometry=new Set();
  const localGates=new WeakMap(),unavailableGate=Object.freeze({isCurrent:()=>false,subscribe:()=>()=>{}});
  membership=Object.freeze({gateFor(model,localGate){const canonical=modelFor(model);if(!canonical||!localGate||typeof localGate!=='object')return unavailableGate;let gates=localGates.get(localGate);if(!gates){gates=new WeakMap();localGates.set(localGate,gates);}let gate=gates.get(model);if(!gate){gate=Object.freeze({isCurrent:()=>modelFor(model)===canonical&&localGate.isCurrent()===true,subscribe(listener){const notify=()=>listener();controller.signal.addEventListener('abort',notify,{once:true});const unsubscribe=localGate.subscribe?.(notify);return()=>{controller.signal.removeEventListener('abort',notify);if(typeof unsubscribe==='function')unsubscribe();};}});gates.set(model,gate);}return gate;}});
  for(const model of input.models){await step('transcript-presentation-membership');members.add(model);keys.set(transcriptSourceIdentity(model),model);}
  const options=createProjectionWorkScope({workQuantum,isCurrent:()=>!controller.signal.aborted});
  if(geneView){const projected=await run(projectGeneStructureModelsWork(input.models,{min,max,center,selected},options),{check,signal:controller.signal,schedule});models=Object.freeze(projected.genes);displayed=Object.freeze(projected.displayed);}
  else{models=Object.freeze(await run(projectTranscriptContextModelsWork(input.models,{min,max},options),{check,signal:controller.signal,schedule}));const identity=selected&&transcriptSourceIdentity(selected);let selectedIndex=-1;for(let index=0;index<models.length;index++){await step('transcript-presentation-selection');if(identity!=null&&transcriptSourceIdentity(models[index])===identity){selectedIndex=index;break;}}displayed=Object.freeze(selectedIndex>=6?[models[selectedIndex],...models.slice(0,5)]:models.slice(0,6));}
  pin=ticket.retain({token,cost:{readers:0,transientBytes:0,retainedBytes,rowSlots:retainedRows,keySlots:0}});ownership=createEvidencePayloadOwnership({...scope,pin});pin=null;finish(ticket);ticket=null;publish();
  const inspect=modelFor(selected);let total=0,boxes=0;
  // An inspected tail outside the viewport is a separate complete source demand.
  if(inspect&&!models.includes(inspect)){const parts=await prepareOwnedCanonicalTranscriptParts(catalogue,inspect,{scope,isCurrent:current,signal:controller.signal,schedule,workQuantum});heldParts.add(parts);cache.set(inspect,parts);publish();}
  for(const model of models){check();const parts=await prepareOwnedCanonicalTranscriptParts(catalogue,model,{scope,isCurrent:current,signal:controller.signal,schedule,workQuantum});heldParts.add(parts);let intersecting=0;
   for(const part of parts.parts){await step('transcript-presentation-count');if(part.end>min&&part.start<max)intersecting++;}total=integer(total+intersecting);
   if(displayed.includes(model)){cache.set(model,parts);const geometry=await prepareOwnedCanonicalTranscriptGeometry(parts,{scope,min,max,includeGeneExonCounts:geneView,isCurrent:current,signal:controller.signal,schedule,workQuantum});heldGeometry.add(geometry);geometries.set(model,geometry);boxes=integer(boxes+Math.min(128,geometry.parts.length));publish();}
   else if(model===inspect){cache.set(model,parts);publish();}else{heldParts.delete(parts);parts.release();}
  }
  counts=Object.freeze({models:models.length,displayedModels:displayed.length,parts:total,geometryParts:boxes});check();const result=snapshot();transferred=true;return result;
 }finally{pin?.release();finish(ticket);if(!transferred){released=true;controller.abort();signal?.removeEventListener('abort',stop);support?.retirementSignal.removeEventListener('abort',stop);for(const geometry of heldGeometry??[])geometry.release();for(const parts of heldParts??[])parts.release();ownership?.release();support?.release();}}
}
