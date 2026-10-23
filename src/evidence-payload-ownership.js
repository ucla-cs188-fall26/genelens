import {EVIDENCE_PROGRESS_LIMITS} from '../shared/evidence-progress-wire.js';
import {sameEvidenceJSON} from '../shared/evidence-wire-equality.js';
const retired=()=>new DOMException('Evidence payload owner retired.','AbortError');
const owners=new WeakMap();
const scopeCurrent=scope=>{try{return scope.ledger.owns(scope)===true;}catch{return false;}};
export function isEvidencePayloadOwnership(handle,scope={}){
 try{const {family,live}=owners.get(handle)||{};return !!family&&family.scope.ledger===scope.ledger&&family.scope.actorId===scope.actorId&&family.scope.sessionToken===scope.sessionToken&&live()&&scopeCurrent(family.scope);}catch{return false;}
}
function familyFor(handle,scope){if(!isEvidencePayloadOwnership(handle,scope))throw TypeError('Current same-scope branded ownership required.');return owners.get(handle).family;}
function createFamily(pin,scope,wire=null,leaves=null){
 if(!scopeCurrent(scope))throw retired();
 let references=0,closed=false;
 const family={scope,wire,views:new WeakSet(),leaves:null,fork};family.leaves=leaves??new Set([family]);
 if(wire)family.views.add(wire.payload);
 function fork(){
  if(closed||!scopeCurrent(scope))throw retired();references++;let released=false;
  const handle=Object.freeze({retain(){if(released)throw retired();return fork();},release(){if(released)return;released=true;if(--references===0){closed=true;pin.release();}}});
  owners.set(handle,{family,live:()=>!released});return handle;
 }
 return fork();
}
// Optional metadata is private producer evidence, not scientific DTO fields.
export function createEvidencePayloadOwnership({pin,ledger,actorId,sessionToken,payload,allocation}={}){
 if(!pin||typeof pin.release!=='function'||typeof ledger?.owns!=='function')throw TypeError('Captured evidence payload pin and ledger required.');
 const scope=Object.freeze({ledger,actorId,sessionToken});let wire=null;
 if(payload!==undefined||allocation!==undefined){
  if(!payload||typeof payload!=='object'||!Object.isFrozen(payload)||!Array.isArray(payload.features)||!Object.isFrozen(payload.features)||Array.isArray(payload.sourceVersions)&&!Object.isFrozen(payload.sourceVersions)||allocation?.kind!=='wire'||!['page','terminal'].includes(allocation.role)||!Number.isSafeInteger(allocation.frameBytes)||allocation.frameBytes<1||allocation.frameBytes>EVIDENCE_PROGRESS_LIMITS.maxFrameBytes||!Number.isSafeInteger(allocation.rows)||allocation.rows<0||allocation.rows!==payload.features.length||allocation.rows>(allocation.role==='page'?EVIDENCE_PROGRESS_LIMITS.maxRowsPerPage:EVIDENCE_PROGRESS_LIMITS.maxFinalRows))throw TypeError('Exact validated wire allocation/payload required.');
  wire=Object.freeze({payload,role:allocation.role,frameBytes:allocation.frameBytes,rows:allocation.rows});
 }
 return createFamily(pin,scope,wire);
}
export function createEvidenceCompositeOwnership(handles,scope){
 if(!Array.isArray(handles)||!handles.length)throw TypeError('Nonempty same-scope ownership list required.');
 const leaves=new Set();for(const handle of handles)for(const leaf of familyFor(handle,scope).leaves)leaves.add(leaf);
 const retained=[];
 try{for(const leaf of leaves)retained.push(leaf.fork());return createFamily({release(){for(const handle of retained)handle.release();}},Object.freeze({ledger:scope.ledger,actorId:scope.actorId,sessionToken:scope.sessionToken}),null,leaves);}
 catch(error){for(const handle of retained)handle.release();throw error;}
}
function wireFamily(handle,scope){const leaves=familyFor(handle,scope).leaves;if(leaves.size!==1)throw TypeError('One exact wire producer required for projection input.');const family=leaves.values().next().value;if(!family.wire)throw TypeError('Validated wire producer allocation required.');return family;}
function equalTop(actual,expected,structural=new Set()){
 if(!actual||typeof actual!=='object'||!Object.isFrozen(actual)||Reflect.ownKeys(actual).length!==Reflect.ownKeys(expected).length)return false;
 for(const key of Reflect.ownKeys(expected)){const a=Object.getOwnPropertyDescriptor(actual,key),b=Object.getOwnPropertyDescriptor(expected,key);if(!a||!Object.hasOwn(a,'value')||!b||!Object.hasOwn(b,'value')||!(structural.has(key)?sameEvidenceJSON(a.value,b.value):Object.is(a.value,b.value)))return false;}
 return true;
}
// Only explicit original producer projections can bind an alias object. Merely
// sharing features does not admit altered source/version/other metadata.
export function registerEvidencePayloadView(handle,data,{kind,id,base}={},scope){
 const family=wireFamily(handle,scope),payload=family.wire.payload;
 if(typeof id!=='string'||!id)throw TypeError('Explicit producer alias ID required.');
 let expected,structural=new Set();
 if(kind==='alias'){
  if(!base||!family.views.has(base))throw TypeError('Registered producer base required.');expected={...base,id};
 }else if(kind==='root'&&family.wire.role==='page'){
  if(!Object.isFrozen(data?.sourceVersions)||!Object.isFrozen(data?.retrievals)||!Object.isFrozen(data?.completeness)||!Array.isArray(data?.retrievals)||!data.retrievals.every(Object.isFrozen))throw TypeError('Immutable original root metadata required.');
  expected={...payload,id,status:'partial',truncated:true,sourceVersions:payload.sourceVersion?[payload.sourceVersion]:[],versionStatus:payload.sourceVersion?'consistent':'unverified',retrievals:[{start:payload.start,end:payload.end,sourceVersion:payload.sourceVersion,fetchedAt:payload.fetchedAt}],completeness:{complete:false,returned:payload.returnedRows,mappingIncomplete:payload.mappingIncomplete===true,invalidRows:Math.max(0,payload.returnedRows-payload.features.length)}};
  structural=new Set(['sourceVersions','retrievals','completeness']);
 }else throw TypeError('Unsupported unaccounted producer projection.');
 if(!equalTop(data,expected,structural))throw TypeError('Producer projection metadata differs from its validated origin.');family.views.add(data);return data;
}
export function readEvidenceProjectionInput(handle,data,scope){
 const family=wireFamily(handle,scope);
 if(!family.views.has(data))throw TypeError('Exact registered wire producer object required.');
 const versions=Array.isArray(data.sourceVersions)?data.sourceVersions.length:0;
 return Object.freeze({frameBytes:family.wire.frameBytes,rows:family.wire.rows,versionEntries:versions+(data.sourceVersion&&data.sourceVersion!=='not supplied'?1:0)});
}
