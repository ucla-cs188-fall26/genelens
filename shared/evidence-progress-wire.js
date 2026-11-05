import {recordFingerprint} from './evidence.js';
import {sameEvidenceJSON} from './evidence-wire-equality.js';
export const EVIDENCE_PROGRESS_LIMITS=Object.freeze({maxFrameBytes:8*1024*1024,maxTotalBytes:32*1024*1024,terminalReserveBytes:64*1024,maxPageFrames:7,maxRowsPerPage:5000,maxObservedRows:35000,maxFinalRows:20000});
const SCHEMA='biolens-evidence-progress/1',textEncoder=new TextEncoder(),abort=()=>new DOMException('Evidence stream owner retired.','AbortError');
function limitsOf(overrides={}){const limits={...EVIDENCE_PROGRESS_LIMITS};for(const [key,value]of Object.entries(overrides)){if(!Object.hasOwn(limits,key)||!Number.isSafeInteger(value)||value<1||value>limits[key])throw Error('Invalid or increased evidence wire limit.');limits[key]=value;}return limits;}
const fail=message=>{throw Error(message);};
const integer=value=>Number.isSafeInteger(value)&&value>=0;
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
function frozen(value){if(value&&typeof value==='object'){Object.values(value).forEach(frozen);Object.freeze(value);}return value;}
const same=sameEvidenceJSON;
// Optional accounting/provenance only. No caller can register an arbitrary graph.
let constructionContexts,constructionPayloads;
const constructionDescriptor=Object.getOwnPropertyDescriptor,constructionHasOwn=Object.hasOwn;
const constructionFreeze=Object.freeze;
const ConstructionWeakMap=WeakMap,ConstructionWeakRef=WeakRef,constructionApply=Reflect.apply;
const constructionGet=WeakMap.prototype.get,constructionSet=WeakMap.prototype.set,constructionDelete=WeakMap.prototype.delete,constructionDeref=WeakRef.prototype.deref;
const getConstruction=(map,key)=>map?constructionApply(constructionGet,map,[key]):undefined;
const setConstruction=(map,key,value)=>constructionApply(constructionSet,map,[key,value]);
const deleteConstruction=(map,key)=>constructionApply(constructionDelete,map,[key]);
const constructionGroups=[[globalThis,['JSON','Object','Array','String','Number','Set','Math','RegExp','TextDecoder']],[JSON,['parse','stringify']],[Object,['values','freeze','hasOwn','getOwnPropertyDescriptor']],[Array,['isArray']],[Array.prototype,['forEach','includes','push',Symbol.iterator]],[String.prototype,['charCodeAt','slice','startsWith','includes']],[Number,['isFinite','isSafeInteger']],[Set.prototype,['add','has']],[Math,['max','floor']],[RegExp.prototype,['test','exec']],[TextDecoder.prototype,['decode']]];
const constructionEnvironment=constructionGroups.flatMap(([object,keys])=>keys.map(key=>({object,key,descriptor:constructionDescriptor(object,key)})));
function constructionEnvironmentCurrent(){
 try{for(let index=0;index<constructionEnvironment.length;index++){const entry=constructionEnvironment[index],actual=constructionDescriptor(entry.object,entry.key),original=entry.descriptor;if(!actual||!original||!constructionHasOwn(actual,'value')||actual.value!==original.value||actual.get!==original.get||actual.set!==original.set||actual.writable!==original.writable||actual.enumerable!==original.enumerable||actual.configurable!==original.configurable)return false;}return true;}catch{return false;}
}
const constructionCost=Object.freeze({readers:0,transientBytes:21504,retainedBytes:11264,rowSlots:352,keySlots:352});
const constructionRetained=Object.freeze({readers:0,transientBytes:0,retainedBytes:11264,rowSlots:176,keySlots:0});
const finishConstructionTicket=ticket=>{if(!ticket)return;const state=ticket.snapshot().status;ticket.release();if(state==='admitted'||state==='retiring')ticket.finish();};
export async function acquireEvidenceConstructionSupport({ledger,actorId,sessionToken,isCurrent,priority,signal}={}){
 const scope=constructionFreeze({ledger,actorId,sessionToken});
 const current=()=>{try{return !signal?.aborted&&ledger.owns(scope)===true&&isCurrent()===true;}catch{return false;}};
 if(!current()||!['foreground','structure','evidence'].includes(priority))return null;
 let ticket,pin;
 try{
  ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority,reservation:constructionCost});
  // Optional metadata must never wait behind its own stream's funded bytes.
  const snapshot=ticket.snapshot();
  if(snapshot.status!=='admitted'&&snapshot.waitingFor!=='confirmation'){Promise.resolve(ticket.ready).catch(()=>{});return null;}
  await awaitEvidenceOwnership(ticket.ready,signal);if(!current())return null;
  pin=ticket.retain({token:constructionFreeze({}),cost:constructionRetained});
  constructionContexts??=new ConstructionWeakMap();constructionPayloads??=new ConstructionWeakMap();
  let references=1,closed=false;const payloads=[],heldPin=pin;
  const state={scope,payloads,live(){try{return !closed&&ledger.owns(scope)===true&&!closed;}catch{return false;}},retain(){if(!state.live())return null;references++;return release;}};
  function release(){if(--references!==0||closed)return;closed=true;for(let index=0;index<payloads.length;index++){const payload=constructionApply(constructionDeref,payloads[index],[]);if(payload)deleteConstruction(constructionPayloads,payload);}payloads.length=0;heldPin.release();}
  const cap=constructionFreeze({release(){if(getConstruction(constructionContexts,cap)!==state)return;deleteConstruction(constructionContexts,cap);release();}});
  setConstruction(constructionContexts,cap,state);pin=null;
  return cap;
 }catch{return null;}finally{pin?.release();finishConstructionTicket(ticket);}
}
function bindConstructionPayload(context,payload,bounds){
 const state=getConstruction(constructionContexts,context);if(!state?.live()||!bounds||!constructionEnvironmentCurrent()||state.payloads.length>=8)return;
 const value=constructionFreeze({maxOwnStringKeys:bounds.maxOwnStringKeys,maxOwnKeyUnits:bounds.maxOwnKeyUnits,maxOwnSymbols:0});
 setConstruction(constructionPayloads,payload,{state,bounds:value,claimed:false});state.payloads.push(new ConstructionWeakRef(payload));
}
function constructionScopeKeyMatches(scope,state,key){const expected=scope&&constructionDescriptor(scope,key);return !!expected&&constructionHasOwn(expected,'value')&&expected.value===state.scope[key];}
export function retainEvidenceConstructionBounds(payload,scope){
 const entry=getConstruction(constructionPayloads,payload);if(!entry)return null;
 if(!constructionScopeKeyMatches(scope,entry.state,'ledger')||!constructionScopeKeyMatches(scope,entry.state,'actorId')||!constructionScopeKeyMatches(scope,entry.state,'sessionToken'))return null;
 if(entry.claimed)return null;
 // Reserve the one holder BEFORE ANY potentially reentrant ownership predicate.
 entry.claimed=true;const release=entry.state.retain();if(!release){entry.claimed=false;return null;}let released=false;
 return constructionFreeze({bounds:entry.bounds,isCurrent:()=>!released&&entry.state.live()&&!released,release(){if(released)return;released=true;entry.claimed=false;release();}});
}

// Linear structural scan with per-object key sets, followed by one native parse.
// No whole-document regexp/backtracking or repeated substring parsing of values.
// Runs on the main thread for every evidence page, so it stays on char codes.
const isNumberCode=code=>code>=48&&code<=57||code===45||code===43||code===46||code===101||code===69;
function strictJSON(text,bounds){
 const length=text.length;let offset=0;
 const white=()=>{while(offset<length){const code=text.charCodeAt(offset);if(code!==32&&code!==13&&code!==10&&code!==9)return;offset++;}};
 function string(key=false){const start=offset++;let escaped=false;while(offset<length){const code=text.charCodeAt(offset++);if(code===34)return key?(escaped?JSON.parse(text.slice(start,offset)):text.slice(start+1,offset-1)):undefined;if(code===92){if(offset>=length)fail('Invalid JSON escape.');escaped=true;offset++;}else if(code<32)fail('Invalid JSON string.');}fail('Unterminated JSON string.');}
 function value(depth){if(depth>64)fail('Evidence JSON nesting bound exceeded.');white();const code=text.charCodeAt(offset);if(code===34){string();return;}if(code===123||code===91){offset++;const close=code===123?125:93,keys=code===123?new Set():null;let count=0,units=keys?0:6;const complete=()=>{if(bounds){bounds.maxOwnStringKeys=Math.max(bounds.maxOwnStringKeys,count+(keys?0:1));bounds.maxOwnKeyUnits=Math.max(bounds.maxOwnKeyUnits,units);}};white();if(text.charCodeAt(offset)===close){offset++;complete();return;}for(;;){white();if(keys){if(text.charCodeAt(offset)!==34)fail('Invalid JSON key.');const key=string(true);if(keys.has(key))fail('Duplicate JSON key.');keys.add(key);if(bounds)units+=key.length;white();if(text.charCodeAt(offset++)!==58)fail('Invalid JSON object.');}else if(bounds){let number=count,digits=1;while(number>=10){number=Math.floor(number/10);digits++;}units+=digits;}count++;value(depth+1);white();const token=text.charCodeAt(offset++);if(token===close){complete();return;}if(token!==44)fail('Invalid JSON separator.');}}
  if(code===116||code===102||code===110)for(const literal of ['true','false','null'])if(text.startsWith(literal,offset)){offset+=literal.length;return;}
  const start=offset;let exponent=false;while(offset<length){const digit=text.charCodeAt(offset);if(!isNumberCode(digit))break;if(digit===101||digit===69)exponent=true;offset++;}if(start===offset)fail('Invalid JSON value.');
  // Only an exponent or a 309+ digit literal can overflow to Infinity.
  if((exponent||offset-start>308)&&Math.abs(Number(text.slice(start,offset)))===Infinity)fail('Nonfinite JSON numeric value.');
 }
 value(0);white();if(offset!==length)fail('Trailing JSON data.');return JSON.parse(text);
}
const legacyStrictJSON=text=>strictJSON(text);
function boundedJSON(value,maximum,encodedOnly=false){
 // UTF-16 units never exceed UTF-8 bytes, so the running unit count fails early
 // without encoding each part; the exact byte bound is checked once at the end.
 const parts=[],ancestors=new Set();let bytes=1; // terminal LF (unit count until the end)
 function append(part){bytes+=part.length;if(bytes>maximum)fail('Evidence frame byte bound exceeded.');parts.push(part);}
 function string(value){if(value.length>maximum)fail('Evidence frame byte bound exceeded.');append(JSON.stringify(value));}
 function visit(value,depth){if(depth>64)fail('Evidence JSON nesting bound exceeded.');if(value===null){append('null');return;}if(typeof value==='string'){string(value);return;}if(typeof value==='number'){if(!Number.isFinite(value))fail('Nonfinite JSON scalar.');append(JSON.stringify(value));return;}if(typeof value==='boolean'){append(String(value));return;}if(!object(value)&&!Array.isArray(value))fail('Non-JSON frame value.');if(ancestors.has(value))fail('Cyclic JSON frame.');const array=Array.isArray(value),proto=Object.getPrototypeOf(value);if(!array&&proto!==Object.prototype&&proto!==null)fail('Nonplain JSON frame.');ancestors.add(value);append(array?'[':'{');const keys=array?null:Object.keys(value),count=array?value.length:keys.length;if(count>maximum-bytes)fail('Evidence frame member bound exceeded.');for(let index=0;index<count;index++){if(index)append(',');const key=array?String(index):keys[index],descriptor=Object.getOwnPropertyDescriptor(value,key);if(!descriptor||!Object.hasOwn(descriptor,'value'))fail('Accessor or sparse JSON frame.');if(!array){string(key);append(':');}visit(descriptor.value,depth+1);}append(array?']':'}');ancestors.delete(value);}
 visit(value,0);const text=parts.join('')+'\n',encoded=textEncoder.encode(text);
 if(encoded.byteLength>maximum)fail('Evidence frame byte bound exceeded.');
 return encodedOnly?encoded:text;
}
export function encodeEvidenceFrame(frame,{limits}={}){const bound=limitsOf(limits);if(frame?.schema!==SCHEMA)fail('Unsupported evidence stream schema.');return boundedJSON(frame,bound.maxFrameBytes,true);}
export function awaitEvidenceOwnership(value,signal){const observed=Promise.resolve(value);if(!signal)return observed;if(signal.aborted){observed.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});observed.then(result=>{signal.removeEventListener('abort',stop);if(signal.aborted)reject(abort());else resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}
const owned=awaitEvidenceOwnership;
function baseIdentity(frame,expected,streamId){if(!object(frame)||frame.schema!==SCHEMA)fail('Unsupported evidence stream schema.');if(frame.streamId!==streamId)fail('Evidence stream identity mismatch.');for(const key of ['source','chrom','start','end','requestedSourceVersion'])if(!same(frame[key],expected[key]))fail('Evidence source/bounds/version mismatch.');if(!integer(frame.seq))fail('Invalid evidence frame sequence.');}
function sourceVersion(value){if(value!==null&&(typeof value!=='string'||!value||value.length>256))fail('Invalid provider version.');return value;}
function validatePage(page,expected,limits){
 if(!object(page)||!integer(page.start)||!integer(page.end)||page.start<expected.start||page.end>expected.end||page.end<=page.start||!integer(page.depth)||page.depth>2)fail('Invalid evidence page bounds.');
 if(!Array.isArray(page.features)||!Array.isArray(page.rowProvenance)||page.rowProvenance.length!==page.features.length||!integer(page.returnedRows)||page.returnedRows<page.features.length||page.returnedRows>limits.maxRowsPerPage||typeof page.truncated!=='boolean')fail('Invalid evidence page row bound.');
 sourceVersion(page.sourceVersion);if(expected.requestedSourceVersion!==null&&page.sourceVersion!==expected.requestedSourceVersion)fail('Pinned provider version mismatch.');
 if(page.returnedRows!==page.features.length&&!page.mappingIncomplete)fail('Unqualified missing mapped evidence rows.');
 if(page.fetchedAt!==null&&(typeof page.fetchedAt!=='string'||!page.fetchedAt||page.fetchedAt.length>256))fail('Invalid retrieval timestamp.');
 for(const feature of page.features)if(!object(feature)||typeof feature.id!=='string'||!feature.id||!Number.isSafeInteger(feature.start)||!Number.isSafeInteger(feature.end)||feature.start<0||feature.end<feature.start||!object(feature.provenance)||!object(feature.details))fail('Invalid source feature.');
 for(const origin of page.rowProvenance)if(!object(origin)||origin.start!==page.start||origin.end!==page.end||sourceVersion(origin.sourceVersion)!==page.sourceVersion||origin.fetchedAt!==page.fetchedAt)fail('Invalid row provenance.');
 const observation={start:page.start,end:page.end,sourceVersion:page.sourceVersion,fetchedAt:page.fetchedAt};
 for(const feature of page.features){
  const provenance=feature.provenance,anchor=feature.anchor;
  if(provenance.source!==expected.source.source||provenance.track!==expected.source.catalogId||provenance.sample!==(expected.source.sample??null)||provenance.sourceVersion!==(page.sourceVersion??'not supplied')||provenance.fetchedAt!==page.fetchedAt)fail('Feature provenance differs from admitted source.');
  if(!same(provenance.retrievals,[observation]))fail('Feature retrieval provenance differs from observed page.');
  if(!object(anchor)||anchor.coordinateDomain!=='reference'||anchor.assembly!==expected.source.assembly||anchor.contig!==expected.chrom||anchor.start0!==feature.start||anchor.end0!==feature.end||anchor.kind!==(feature.start===feature.end?'boundary':'interval')||anchor.revision!==(page.sourceVersion??'reference')||anchor.sample!==(expected.source.sample??null)||!['+','-','.'].includes(feature.strand)||anchor.strand!==feature.strand)fail('Feature anchor differs from admitted source/bounds.');
 }
}
function withoutOrigin(feature){const {provenance,anchor,...rest}=feature,{revision,...fixedAnchor}=anchor;return {...rest,anchor:fixedAnchor};}
function mergeChildren(children){const groups=new Map();for(const child of children){const occurrences=new Map();for(const feature of child){const key=recordFingerprint(feature.details),index=occurrences.get(key)||0;occurrences.set(key,index+1);const group=groups.get(key)||[];if(group[index]){
 // Raw-row fingerprint/occurrence matches the producer. A collision or changed
 // biological/normalized field is NOT resolved by discarding it. Only origin-
 // derived provenance and already page-validated anchor.revision may differ.
 if(!same(group[index].details,feature.details)||!same(withoutOrigin(group[index]),withoutOrigin(feature)))fail('Conflicting normalized rows for one source occurrence.');
 group[index]={...group[index],provenance:{...group[index].provenance,retrievals:[...group[index].provenance.retrievals,...feature.provenance.retrievals]}};
 }else group[index]=feature;groups.set(key,group);}}return [...groups.values()].flat();}
function completeRows(pages,start,end,depth=0){const page=pages.find(page=>page.start===start&&page.end===end&&page.depth===depth);if(!page)fail('Missing compatible gap-free page coverage.');if(page.mappingIncomplete)fail('Unmapped evidence rows remain incomplete.');if(!page.truncated)return page.features;if(depth>=2||end-start<=1)fail('Capped page remains incomplete.');const mid=Math.floor((start+end)/2);return mergeChildren([completeRows(pages,start,mid,depth+1),completeRows(pages,mid,end,depth+1)]);}
// Compact wire (opt-in, ?wire=compact): a feature's anchor and provenance are
// exactly what validatePage requires of them, so the writer omits them when they
// equal this reconstruction and the reader restores them before validation. A
// complete terminal may likewise omit features equal to the merged pages.
function sourceFeatureOrigin(feature,page,expected){
 return {anchor:{kind:feature.start===feature.end?'boundary':'interval',assembly:expected.source.assembly,contig:expected.chrom,revision:page.sourceVersion??'reference',coordinateDomain:'reference',start0:feature.start,end0:feature.end,strand:feature.strand,sample:expected.source.sample??null},
  provenance:{source:expected.source.source,track:expected.source.catalogId,sourceVersion:page.sourceVersion??'not supplied',coordinateConvention:'0-based-half-open',sample:expected.source.sample??null,fetchedAt:page.fetchedAt,retrievals:[{start:page.start,end:page.end,sourceVersion:page.sourceVersion,fetchedAt:page.fetchedAt}]}};
}
export function compactEvidencePage(page,authority){
 return {...page,features:page.features.map(feature=>{
  if(!object(feature)||!object(feature.anchor)||!object(feature.provenance))return feature;
  // Restored in place (just before measurement), so key order survives too.
  const keys=Object.keys(feature),at=keys.indexOf('anchor');
  if(keys[at+1]!=='provenance'||keys[at+2]!=='measurement')return feature;
  const origin=sourceFeatureOrigin(feature,page,authority);
  if(!same(feature.anchor,origin.anchor)||!same(feature.provenance,origin.provenance))return feature;
  const {anchor,provenance,...rest}=feature;return rest;
 })};
}
function restoreCompactPage(page,expected){
 if(!object(page)||!Array.isArray(page.features))return page;
 return {...page,features:page.features.map(feature=>{
  if(!object(feature)||Object.hasOwn(feature,'anchor')||Object.hasOwn(feature,'provenance')||!Object.hasOwn(feature,'measurement')||!Number.isSafeInteger(feature.start)||!Number.isSafeInteger(feature.end))return feature;
  const origin=sourceFeatureOrigin(feature,page,expected),restored={};
  for(const key of Object.keys(feature)){if(key==='measurement'){restored.anchor=origin.anchor;restored.provenance=origin.provenance;}restored[key]=feature[key];}
  return restored;
 })};
}
// The merged features a complete terminal must carry for these pages, or null.
export function completeEvidenceFeatures(pages,start,end){try{return completeRows(pages,start,end);}catch{return null;}}
function incompleteSnapshot(root){return frozen({features:root.features,status:'partial',truncated:true,sourceVersion:root.sourceVersion,rowProvenance:root.rowProvenance,completeness:{complete:false,returned:root.returnedRows}});}

// Same finite/duplicate-key/depth64 core; callers MUST bound UTF8 bytes before
// invoking it. Evidence call sites and their original semantics are unchanged.
export {legacyStrictJSON as parseBoundedFiniteJSON};
export async function readEvidenceProgress(response,options={}){
 let {expected,signal,isCurrent=()=>true,onPage=()=>{},onValidatedTerminal,onValidatedIncomplete,onReaderCleanup,onCleanupObserverFailure,limits:overrides}=options;
 const constructionSupport=constructionDescriptor(options,'constructionSupport')?.value;
 const limits=limitsOf(overrides);if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native evidence AbortSignal required.');
 const current=()=>{let live=false;try{live=isCurrent()===true;}catch{}if(!live||signal?.aborted)throw abort();};current();
 if(!object(expected)||!object(expected.source)||typeof expected.chrom!=='string'||!expected.chrom||expected.chrom.length>256||!integer(expected.start)||!integer(expected.end)||expected.end<=expected.start||!Object.hasOwn(expected,'requestedSourceVersion'))fail('Invalid expected evidence authority.');
 sourceVersion(expected.requestedSourceVersion);expected=frozen(strictJSON(boundedJSON(expected,limits.maxFrameBytes)));
 if(!response?.ok||!/^application\/x-ndjson(?:\s*;.*)?$/i.test(response.headers?.get('content-type')||''))fail('Evidence content type/header unavailable.');
 const streamId=response.headers.get('x-biolens-evidence-stream');if(!streamId||streamId.length>128||!response.body)fail('Evidence stream header unavailable.');
 const reader=response.body.getReader(),buffer=new Uint8Array(limits.maxFrameBytes),pages=[],versions=new Set();let used=0,total=0,rows=0,seq=0,terminal=null,root=null,cleanEOF=false;
 async function frame(raw){current();if(terminal)fail('Frame after evidence terminal.');const bounds=constructionSupport!==undefined&&getConstruction(constructionContexts,constructionSupport)?.live()&&constructionEnvironmentCurrent()?{maxOwnStringKeys:0,maxOwnKeyUnits:0}:undefined;const value=strictJSON(new TextDecoder('utf-8',{fatal:true}).decode(raw),bounds);baseIdentity(value,expected,streamId);if(value.seq!==seq++)fail('Noncontiguous evidence frame sequence.');
  if(value.type==='page'){
   if(pages.length>=limits.maxPageFrames)fail('Evidence page limit exceeded.');const page=restoreCompactPage(value.page,expected);validatePage(page,expected,limits);
   if(!pages.length&&(page.start!==expected.start||page.end!==expected.end||page.depth!==0))fail('Initial page does not cover requested source bounds.');if(pages.some(prior=>prior.start===page.start&&prior.end===page.end&&prior.depth===page.depth))fail('Duplicate evidence page bounds.');
   if(pages.length&&!pages.some(parent=>{const mid=Math.floor((parent.start+parent.end)/2);return parent.truncated&&page.depth===parent.depth+1&&((page.start===parent.start&&page.end===mid)||(page.start===mid&&page.end===parent.end));}))fail('Page is not an observed capped parent child.');
   if(page.sourceVersion!==null)versions.add(page.sourceVersion);if(versions.size>1)fail('Conflicting provider versions.');rows+=page.returnedRows;if(rows>limits.maxObservedRows)fail('Evidence observed row bound exceeded.');
   const immutable=frozen(page);if(bounds)bindConstructionPayload(constructionSupport,immutable,bounds);pages.push(immutable);root??=immutable;await owned(onPage(immutable,Object.freeze(bounds?{frameBytes:raw.byteLength+1,rows:immutable.features.length,constructionLookup:true}:{frameBytes:raw.byteLength+1,rows:immutable.features.length})),signal);current();return;
  }
  if(!root)fail('Terminal without original partial page.');
  if(value.type==='incomplete'){if(value.lastPageSeq!==seq-2||!object(value.error)||typeof value.error.message!=='string')fail('Invalid incomplete terminal.');if(onValidatedIncomplete){await owned(onValidatedIncomplete(frozen(value.error),Object.freeze({frameBytes:raw.byteLength+1,rows:0})),signal);current();}terminal={status:'incomplete',snapshot:incompleteSnapshot(root),error:value.error};return;}
  if(value.type!=='complete')fail('Unknown evidence frame type.');let snapshot=value.snapshot;
  if(object(snapshot)&&snapshot.featuresFromPages===true&&!Object.hasOwn(snapshot,'features')){const features=completeRows(pages,expected.start,expected.end);snapshot=Object.fromEntries(Object.entries(snapshot).map(([key,item])=>key==='featuresFromPages'?['features',features]:[key,item]));}
  if(!object(snapshot)||!Array.isArray(snapshot.features)||snapshot.features.length>limits.maxFinalRows||snapshot.completeness?.complete!==true||snapshot.truncated!==false||!['ready','empty','complete'].includes(snapshot.status))fail('Invalid complete terminal row bound/status.');
  const features=completeRows(pages,expected.start,expected.end);if(!same(features,snapshot.features))fail('Terminal features/provenance do not match observed compatible pages.');
  const unknown=pages.some(page=>page.sourceVersion===null),version=unknown?null:[...versions][0]??null;if(snapshot.sourceVersion!==version||!same(snapshot.sourceVersions||[],[...versions])||snapshot.versionStatus!==(unknown?'unverified':'consistent')||snapshot.completeness.returned!==features.length)fail('Terminal source version/count differs from observations.');
  const retrievals=pages.map(page=>({start:page.start,end:page.end,sourceVersion:page.sourceVersion,fetchedAt:page.fetchedAt}));if(!same(snapshot.retrievals,retrievals))fail('Terminal retrieval ledger differs from observed pages.');
  const immutable=frozen(snapshot);if(bounds)bindConstructionPayload(constructionSupport,immutable,bounds);
  if(onValidatedTerminal){await owned(onValidatedTerminal(immutable,Object.freeze(bounds?{frameBytes:raw.byteLength+1,rows:immutable.features.length,constructionLookup:true}:{frameBytes:raw.byteLength+1,rows:immutable.features.length})),signal);current();}
  terminal={status:'complete',snapshot:immutable};
 }
 try{
  for(;;){current();const next=await owned(reader.read(),signal);current();if(next.done){cleanEOF=true;break;}if(!(next.value instanceof Uint8Array))fail('Evidence reader returned non-byte data.');total+=next.value.byteLength;if(total>limits.maxTotalBytes)fail('Evidence total byte bound exceeded.');
   for(const byte of next.value){if(used+1>limits.maxFrameBytes)fail('Evidence frame byte bound exceeded.');if(byte===10){if(!used)fail('Blank evidence frame.');await frame(buffer.subarray(0,used));used=0;}else buffer[used++]=byte;}
  }
  if(used||!terminal)fail('Incomplete evidence frame or premature EOF.');current();return frozen(terminal);
 }catch(error){if(error?.name==='AbortError'||signal?.aborted)throw abort();if(!root)throw error;return frozen({status:'incomplete',snapshot:incompleteSnapshot(root),error:{code:'INVALID_OR_INCOMPLETE_STREAM',message:String(error?.message??error)}});}
 finally{
  // This is allocation cleanup only, never a scientific completeness verdict.
  // Observer failures cannot prevent actual cleanup or replace its result.
  const observerFailure=()=>{
   if(!onCleanupObserverFailure)return;
   try{Promise.resolve(onCleanupObserverFailure(Object.freeze({code:'CLEANUP_OBSERVER_FAILED'}))).catch(()=>{});}catch{}
  };
  const notify=(status,reason)=>{
   if(!onReaderCleanup)return;
   try{Promise.resolve(onReaderCleanup(Object.freeze({status,reason}))).catch(observerFailure);}catch{observerFailure();}
  };
  let cancellation,cancelThrew=false;
  if(!cleanEOF){try{cancellation=Promise.resolve(reader.cancel());}catch{cancelThrew=true;}}
  try{reader.releaseLock();}
  catch(error){cancellation?.catch(()=>{});notify('unconfirmed','release-lock-failed');throw error;}
  if(cleanEOF)notify('confirmed','clean-eof');
  else if(cancelThrew)notify('unconfirmed','cancel-threw');
  else cancellation.then(()=>notify('confirmed','cancelled'),()=>notify('unconfirmed','cancel-rejected'));
 }
}
