import {encodeEvidenceFrame,EVIDENCE_PROGRESS_LIMITS,compactEvidencePage,completeEvidenceFeatures} from '../shared/evidence-progress-wire.js';
import {sameEvidenceJSON} from '../shared/evidence-wire-equality.js';

const schema='biolens-evidence-progress/1';
const abort=()=>new DOMException('Evidence response owner retired.','AbortError');
const publicFailure=Object.freeze({code:'EVIDENCE_INCOMPLETE',message:'Evidence stream incomplete; retained original observations are not evaluated absence.'});
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};

// A single owned response, not an internal queue. Delivery counters mean local
// handoff to Node's writable protocol, never confirmed receipt by the client.
export function createEvidenceProgressWriter(response,{signal,streamId,limits:overrides={},compact=false}={}){
 if(!response||typeof response.write!=='function'||typeof response.end!=='function'||typeof response.setHeader!=='function'||typeof response.on!=='function'||typeof response.removeListener!=='function')throw TypeError('Native writable response protocol required.');
 if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native response AbortSignal required.');
 if(typeof streamId!=='string'||!streamId||streamId.length>128||!/^[-a-zA-Z0-9_]+$/.test(streamId))throw Error('Invalid evidence stream id.');
 const limits={...EVIDENCE_PROGRESS_LIMITS};
 for(const [key,value]of Object.entries(overrides)){if(!Object.hasOwn(limits,key)||!Number.isSafeInteger(value)||value<1||value>limits[key])throw Error('Invalid or increased evidence writer limit.');limits[key]=value;}
 if(limits.terminalReserveBytes>=limits.maxTotalBytes)throw Error('Evidence terminal reserve exceeds total bound.');
 const written=[];let authority=null,sequence=0,pages=0,observedRows=0,bytes=0,terminal=null,pending=false,failed=false;
 const alive=()=>{if(signal?.aborted)throw abort();if(failed||response.destroyed||response.writableEnded)throw Error('Evidence response closed or ended.');};
 const serial=async operation=>{if(pending)throw Error('Evidence writer requires serial calls; operation pending.');if(terminal)throw Error('Evidence response terminal already closed.');pending=true;try{alive();return await operation();}finally{pending=false;}};
 function snapshotAuthority(value){
  // Reuse the encoder's bounded JSON validation; never retain caller authority.
  const encoded=encodeEvidenceFrame({schema,streamId,seq:0,type:'authority',authority:value},{limits});
  const captured=JSON.parse(new TextDecoder().decode(encoded)).authority;
  if(!plain(captured)||!plain(captured.source)||typeof captured.chrom!=='string'||!captured.chrom||!Number.isSafeInteger(captured.start)||!Number.isSafeInteger(captured.end)||captured.start<0||captured.end<=captured.start||!Object.hasOwn(captured,'requestedSourceVersion'))throw Error('Invalid canonical evidence authority.');
  return freeze(captured);
 }
 function frame(type,payload){return {schema,streamId,seq:sequence,...authority,type,...payload};}
 function encode(value,isTerminal=false,incomplete=false){
  const encoded=encodeEvidenceFrame(value,{limits:incomplete?{...limits,maxFrameBytes:Math.min(limits.maxFrameBytes,limits.terminalReserveBytes)}:limits});
  if(bytes+encoded.byteLength>limits.maxTotalBytes-(isTerminal?0:limits.terminalReserveBytes))throw Error('Evidence total byte bound/reserve exceeded.');
  return encoded;
 }
 async function write(encoded){
  alive();
  try{await new Promise((resolve,reject)=>{
   let writing=true,drained=false,settled=false,failure=null;
   const cleanup=()=>{response.removeListener('drain',drain);response.removeListener('close',close);response.removeListener('error',error);signal?.removeEventListener('abort',cancel);};
   const finish=(exception)=>{if(settled)return;settled=true;cleanup();if(exception)reject(exception);else resolve();};
   const rejectNow=exception=>{failure??=exception;if(!writing)finish(failure);};
   const drain=()=>{drained=true;if(!writing)finish(failure);};
   const close=()=>rejectNow(Error('Evidence response closed during write.'));
   const error=exception=>rejectNow(exception instanceof Error?exception:Error('Evidence response transport error.'));
   const cancel=()=>rejectNow(abort());
   response.on('drain',drain);response.on('close',close);response.on('error',error);signal?.addEventListener('abort',cancel,{once:true});
   let accepted;
   try{alive();bytes+=encoded.byteLength;accepted=response.write(encoded);if(typeof response.flush==='function')response.flush();if(accepted!==true&&accepted!==false){Promise.resolve(accepted).catch(()=>{});throw Error('Evidence writable returned a nonboolean result.');}}
   catch(exception){failure??=exception;}
   writing=false;if(failure)finish(failure);else if(accepted===true||drained)finish();
  });alive();}
  catch(error){failed=true;throw error;}
 }
 async function page({authority:requested,page:value}={}){return serial(async()=>{
  if(!plain(value)||!Array.isArray(value.features)||!Number.isSafeInteger(value.returnedRows)||value.returnedRows<value.features.length||value.returnedRows>limits.maxRowsPerPage)throw Error('Evidence page row bound exceeded.');
  if(pages>=limits.maxPageFrames||observedRows+value.returnedRows>limits.maxObservedRows)throw Error('Evidence page/observed row limit exceeded.');
  const rowCount=value.returnedRows,captured=snapshotAuthority(requested);
  if(authority&&JSON.stringify(authority)!==JSON.stringify(captured))throw Error('Evidence page authority changed.');
  if(!authority&&(value.start!==captured.start||value.end!==captured.end||value.depth!==0))throw Error('Initial evidence page must cover exact authority bounds.');
  const candidate=authority??captured;
  if(!authority)encode({schema,streamId,seq:limits.maxPageFrames,...candidate,type:'incomplete',lastPageSeq:limits.maxPageFrames-1,error:publicFailure},true,true);
  // Preflight the complete first frame before exposing headers or adopting it.
  const encoded=encode({schema,streamId,seq:sequence,...candidate,type:'page',page:compact?compactEvidencePage(value,candidate):value});
  if(!authority){alive();response.setHeader('content-type','application/x-ndjson');response.setHeader('x-biolens-evidence-stream',streamId);authority=candidate;}
  await write(encoded);sequence++;pages++;observedRows+=rowCount;if(compact)written.push(value);
 });}
 async function complete(value){return serial(async()=>{
  if(!authority)throw Error('Evidence terminal requires initial page.');
  if(!plain(value)||!Array.isArray(value.features)||value.features.length>limits.maxFinalRows||value.completeness?.complete!==true||value.truncated!==false||!['ready','empty','complete'].includes(value.status))throw Error('Evidence complete terminal row/status bound violated.');
  // Compact readers rebuild terminal features from the pages they validated.
  let snapshot=value;
  if(compact){const merged=completeEvidenceFeatures(written,authority.start,authority.end);if(merged&&sameEvidenceJSON(merged,value.features))snapshot=Object.fromEntries(Object.entries(value).map(([key,item])=>key==='features'?['featuresFromPages',true]:[key,item]));}
  const encoded=encode(frame('complete',{snapshot}),true);await write(encoded);try{response.end();}catch(error){failed=true;throw error;}sequence++;terminal='complete';
 });}
 async function incomplete(_error){return serial(async()=>{
  if(!authority)throw Error('Evidence incomplete terminal requires initial page.');
  const encoded=encode(frame('incomplete',{lastPageSeq:sequence-1,error:publicFailure}),true,true);
  await write(encoded);try{response.end();}catch(error){failed=true;throw error;}sequence++;terminal='incomplete';
 });}
 return Object.freeze({page,complete,incomplete,snapshot:()=>Object.freeze({phase:terminal?'terminal':failed?'failed':authority?'streaming':'idle',pages,observedRows,bytes,terminal,pending})});
}
