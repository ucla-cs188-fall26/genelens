import {readOwnedRecordedSessionRun} from './owned-recorded-run-session.js';
import {motifNavigationTargets} from '../shared/result-navigation.js';
const freeze=Object.freeze;
const abort=()=>new DOMException('Recorded run derivative preparation retired.','AbortError');
const unavailable=()=>Object.assign(Error('Original owned recorded session is unavailable.'),{name:'UnpreparableInputError'});
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Recorded derivative accounting exceeds safe integer capacity.'),{name:'ResourceLimitError'});return value;};
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}

/** Source-only full navigation output, before any display slice. This does not
 * certify live scene state, SequenceProposal applicability or native source. */
export function prepareOwnedRecordedRunDerivatives(value,options={}){return prepare(value,options,null);}
/** Exact original packet and original application/json Blob/URL. The owner must
 * call release only after actual consumer/download settlement; no timeout refunds
 * backing while a captured consumer still owns it. No UI activation here. */
export function prepareOwnedRecordedRunExport(value,options={}){
 if(!['input','solution','research'].includes(options.artifact))throw TypeError('Original recorded export artifact required.');
 return prepare(value,options,options.artifact);
}
async function prepare(value,{scope,isCurrent,signal,downloadName}={},artifact){
 if(typeof isCurrent!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Exact recorded derivative owner and cancellation signal required.');
 if(downloadName!==undefined&&typeof downloadName!=='string')throw TypeError('Original filename text required.');
 let descriptor=readOwnedRecordedSessionRun(value,scope);value=null;if(!descriptor)throw unavailable();
 const controller=new AbortController();let source,ticket,pin,targets,text,blob,url,transferred=false;
 const stop=()=>controller.abort();signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();
 const current=()=>{if(controller.signal.aborted)return false;const ready=source?.isCurrent()===true&&isCurrent()===true&&!signal?.aborted&&source.isCurrent();if(!ready)controller.abort();return ready&&!controller.signal.aborted;};
 const check=()=>{if(!current())throw abort();};
 const cleanup=()=>{if(url)URL.revokeObjectURL(url);url=null;targets=null;text=null;blob=null;downloadName=null;descriptor=null;isCurrent=null;const heldSource=source,heldPin=pin;source=null;pin=null;heldSource?.retirementSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);heldPin?.release();heldSource?.release();};
 try{
  source=await descriptor.acquire({signal:controller.signal});descriptor=null;source.retirementSignal.addEventListener('abort',stop,{once:true});check();
  const shape=source.counts;let retainedBytes,retainedRows,transientBytes,keySlots;
  if(artifact){
   // JSON escaping (six code units), repeated input/manifest branches, pretty
   // indentation and scalar spelling. This bound uses already funded census and
   // existing string length only, before packet/JSON/Blob/URL construction.
   const units=integer(24*shape.stringUnits+24*shape.totalOwnKeyUnits+64*(shape.scalars+shape.objects+shape.arrays+shape.totalOwnKeys)+4*(shape.maxDepth+4)*shape.totalOwnKeys+2*(source.input?.length??0)+2*(downloadName?.length??0)+8192);
   retainedBytes=integer(8*units+8192);retainedRows=integer(8*shape.totalOwnKeys+128);transientBytes=integer(16*units+8192);keySlots=integer(4*shape.totalOwnKeys+128);
  }else{
   // Same original adapter bound as original snapshot preparation: at most
   // three feature wrappers/occurrence plus normalized strings and target rows.
   retainedBytes=integer(1024*shape.totalOwnKeys+16*shape.stringUnits+16384);retainedRows=integer(64*shape.totalOwnKeys+8*(shape.objects+shape.arrays)+512);transientBytes=integer(retainedBytes+32*shape.stringUnits+256*shape.totalOwnKeys+8192);keySlots=integer(16*shape.totalOwnKeys+256);
  }
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes,retainedBytes,rowSlots:integer(retainedRows+16*shape.totalOwnKeys+128),keySlots}});await wait(ticket.ready,controller.signal);check();
  if(artifact){text=artifact==='input'?source.input:JSON.stringify(artifact==='solution'?{kind:source.manifest?.module||source.kind,input:source.resultInput,result:source.result,manifest:source.manifest}:{manifest:source.manifest,input:source.resultInput,result:source.result},null,2);blob=new Blob([text],{type:'application/json'});url=URL.createObjectURL(blob);}else{targets=motifNavigationTargets(source.manifest,source.result);for(const target of targets)freeze(target);freeze(targets);}
  check();pin=ticket.retainPhysical({token:freeze({}),cost:{readers:0,transientBytes:0,retainedBytes,rowSlots:retainedRows,keySlots:0}});let released=false;
  const output=freeze({get targets(){return released?null:targets;},get text(){return released?null:text;},get blob(){return released?null:blob;},get url(){return released?null:url;},retirementSignal:controller.signal,isCurrent:()=>!released&&current(),release(){if(released)return;controller.abort();cleanup();released=true;}});transferred=true;return output;
 }finally{descriptor=null;finish(ticket);if(!transferred){controller.abort();cleanup();}}
}
