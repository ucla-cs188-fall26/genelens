import {EVIDENCE_PROGRESS_LIMITS,retainEvidenceConstructionBounds} from '../shared/evidence-progress-wire.js';
import {sameEvidenceJSON} from '../shared/evidence-wire-equality.js';
const retired=()=>new DOMException('Evidence payload owner retired.','AbortError');
const owners=new WeakMap();
const views=new WeakMap();
const ownDescriptor=Object.getOwnPropertyDescriptor;
const wireConstruction=wire=>wire?ownDescriptor(wire,'construction')?.value:undefined;
const scopeCurrent=scope=>{try{return scope.ledger.owns(scope)===true;}catch{return false;}};
export function isEvidencePayloadOwnership(handle,scope={}){
 try{const {family,live}=owners.get(handle)||{};return !!family&&family.scope.ledger===scope.ledger&&family.scope.actorId===scope.actorId&&family.scope.sessionToken===scope.sessionToken&&live()&&scopeCurrent(family.scope);}catch{return false;}
}
function familyFor(handle,scope){if(!isEvidencePayloadOwnership(handle,scope))throw TypeError('Current same-scope branded ownership required.');return owners.get(handle).family;}
function createFamily(pin,scope,wire=null,leaves=null){
 if(!scopeCurrent(scope))throw retired();
 let references=0,closed=false;
 const family={scope,wire,leaves:null,fork};family.leaves=leaves??new Set([family]);
 if(wire)views.set(wire.payload,{leaves:new Set([family]),root:wire.role==='incomplete'?null:family,metadata:wire.role==='incomplete'?family:null});
 function fork(){
  if(closed||!scopeCurrent(scope))throw retired();references++;let released=false;
  const handle=Object.freeze({retain(){if(released)throw retired();return fork();},release(){if(released)return;released=true;if(--references===0){closed=true;wireConstruction(wire)?.release();pin.release();}}});
  owners.set(handle,{family,live:()=>!released});return handle;
 }
 return fork();
}
// Optional metadata is private producer evidence, not scientific DTO fields.
export function createEvidencePayloadOwnership({pin,ledger,actorId,sessionToken,payload,allocation}={}){
 if(!pin||typeof pin.release!=='function'||typeof ledger?.owns!=='function')throw TypeError('Captured evidence payload pin and ledger required.');
 const scope=Object.freeze({ledger,actorId,sessionToken});let wire=null;
 if(payload!==undefined||allocation!==undefined){
  if(!payload||typeof payload!=='object'||!Object.isFrozen(payload)||allocation?.kind!=='wire'||!['page','terminal','incomplete'].includes(allocation.role)||!Number.isSafeInteger(allocation.frameBytes)||allocation.frameBytes<1||allocation.frameBytes>EVIDENCE_PROGRESS_LIMITS.maxFrameBytes||!Number.isSafeInteger(allocation.rows)||allocation.rows<0)throw TypeError('Exact validated wire allocation/payload required.');
  if(allocation.role==='incomplete'){
   if(allocation.rows!==0||typeof payload.message!=='string')throw TypeError('Validated incomplete metadata has zero scientific rows.');
  }else if(!Array.isArray(payload.features)||!Object.isFrozen(payload.features)||Array.isArray(payload.sourceVersions)&&!Object.isFrozen(payload.sourceVersions)||allocation.rows!==payload.features.length||allocation.rows>(allocation.role==='page'?EVIDENCE_PROGRESS_LIMITS.maxRowsPerPage:EVIDENCE_PROGRESS_LIMITS.maxFinalRows))throw TypeError('Exact validated scientific row allocation required.');
  // Public metadata is a lookup hint only; exact private decoder registration
  // still decides. Default-off payloads keep the original metadata shape.
  const construction=ownDescriptor(allocation,'constructionLookup')?.value===true&&allocation.role!=='incomplete'?retainEvidenceConstructionBounds(payload,scope):null;
  wire=Object.freeze(construction?{payload,role:allocation.role,frameBytes:allocation.frameBytes,rows:allocation.rows,construction}:{payload,role:allocation.role,frameBytes:allocation.frameBytes,rows:allocation.rows});
 }
 try{return createFamily(pin,scope,wire);}catch(error){wireConstruction(wire)?.release();throw error;}
}
export function readEvidenceOwnershipConstructionBounds(handle,scope){
 const family=familyFor(handle,scope);let maxOwnStringKeys=0,maxOwnKeyUnits=0,observed=false;
 for(const leaf of family.leaves){
  if(!leaf.wire||leaf.wire.role==='incomplete')continue;
  const construction=wireConstruction(leaf.wire);if(!construction?.isCurrent())return null;
  const bounds=construction.bounds;maxOwnStringKeys=Math.max(maxOwnStringKeys,bounds.maxOwnStringKeys);maxOwnKeyUnits=Math.max(maxOwnKeyUnits,bounds.maxOwnKeyUnits);observed=true;
 }
 return observed?Object.freeze({maxOwnStringKeys,maxOwnKeyUnits,maxOwnSymbols:0}):null;
}
export function evidenceOwnedConstructionField(handle,scope,key,value){
 if(typeof key!=='string')return false;
 const family=familyFor(handle,scope);
 for(const leaf of family.leaves){const construction=wireConstruction(leaf.wire);if(construction?.isCurrent()&&ownDescriptor(leaf.wire.payload,key)?.value===value)return true;}
 return false;
}
export function createEvidenceCompositeOwnership(handles,scope){
 if(!Array.isArray(handles)||!handles.length)throw TypeError('Nonempty same-scope ownership list required.');
 const leaves=new Set();for(const handle of handles)for(const leaf of familyFor(handle,scope).leaves)leaves.add(leaf);
 const retained=[];
 try{for(const leaf of leaves)retained.push(leaf.fork());return createFamily({release(){for(const handle of retained)handle.release();}},Object.freeze({ledger:scope.ledger,actorId:scope.actorId,sessionToken:scope.sessionToken}),null,leaves);}
 catch(error){for(const handle of retained)handle.release();throw error;}
}
function wireFamily(handle,scope){const leaves=familyFor(handle,scope).leaves;if(leaves.size!==1)throw TypeError('One exact wire producer required for projection input.');const family=leaves.values().next().value;if(!family.wire)throw TypeError('Validated wire producer allocation required.');return family;}
function associationFor(handle,data,scope){const family=familyFor(handle,scope),association=views.get(data);if(!association||association.leaves.size!==family.leaves.size||![...association.leaves].every(leaf=>family.leaves.has(leaf)))throw TypeError('Exact registered supporting producer set required.');return association;}
function equalTop(actual,expected,structural=new Set()){
 if(!actual||typeof actual!=='object'||!Object.isFrozen(actual)||Reflect.ownKeys(actual).length!==Reflect.ownKeys(expected).length)return false;
 for(const key of Reflect.ownKeys(expected)){const a=Object.getOwnPropertyDescriptor(actual,key),b=Object.getOwnPropertyDescriptor(expected,key);if(!a||!Object.hasOwn(a,'value')||!b||!Object.hasOwn(b,'value')||!(structural.has(key)?sameEvidenceJSON(a.value,b.value):Object.is(a.value,b.value)))return false;}
 return true;
}
// Only explicit original producer projections can bind an alias object. Merely
// sharing features does not admit altered source/version/other metadata.
export function registerEvidencePayloadView(handle,data,{kind,id,base,error}={},scope){
 if(typeof id!=='string'||!id)throw TypeError('Explicit producer alias ID required.');
 let expected,association,structural=new Set();
 if(kind==='alias'){
  association=associationFor(handle,base,scope);expected={...base,id};
 }else if(kind==='terminal'){
  const family=wireFamily(handle,scope);if(family.wire.role!=='terminal')throw TypeError('Validated terminal producer required.');association=views.get(family.wire.payload);expected={...family.wire.payload,id};
 }else if(kind==='root'){
  const family=wireFamily(handle,scope),payload=family.wire.payload;if(family.wire.role!=='page')throw TypeError('Validated original page required.');association=views.get(payload);
  if(!Object.isFrozen(data?.sourceVersions)||!Object.isFrozen(data?.retrievals)||!Object.isFrozen(data?.completeness)||!Array.isArray(data?.retrievals)||!data.retrievals.every(Object.isFrozen))throw TypeError('Immutable original root metadata required.');
  expected={...payload,id,status:'partial',truncated:true,sourceVersions:payload.sourceVersion?[payload.sourceVersion]:[],versionStatus:payload.sourceVersion?'consistent':'unverified',retrievals:[{start:payload.start,end:payload.end,sourceVersion:payload.sourceVersion,fetchedAt:payload.fetchedAt}],completeness:{complete:false,returned:payload.returnedRows,mappingIncomplete:payload.mappingIncomplete===true,invalidRows:Math.max(0,payload.returnedRows-payload.features.length)}};
  structural=new Set(['sourceVersions','retrievals','completeness']);
 }else if(kind==='incomplete'){
  const family=familyFor(handle,scope),origin=views.get(base),metadata=[...family.leaves].find(leaf=>leaf.wire?.role==='incomplete'&&leaf.wire.payload===error);
  if(!origin?.root||origin.metadata||family.leaves.size!==2||!family.leaves.has(origin.root)||!metadata||typeof error?.message!=='string'||!Object.isFrozen(data?.completeness))throw TypeError('Exact validated root plus incomplete metadata producer required.');
  association={leaves:new Set([origin.root,metadata]),root:origin.root,metadata};expected={...base,id,completionError:error.message,completeness:{...base.completeness,complete:false}};structural=new Set(['completeness']);
 }else throw TypeError('Unsupported unaccounted producer projection.');
 if(!equalTop(data,expected,structural))throw TypeError('Producer projection metadata differs from its validated origin.');views.set(data,association);return data;
}
export function readEvidenceProjectionInput(handle,data,scope){
 const association=associationFor(handle,data,scope);if(!association.root)throw TypeError('Metadata alone cannot certify scientific projection rows.');
 const versions=Array.isArray(data.sourceVersions)?data.sourceVersions.length:0;
 return Object.freeze({frameBytes:association.root.wire.frameBytes+(association.metadata?.wire.frameBytes??0),rows:association.root.wire.rows,versionEntries:versions+(data.sourceVersion&&data.sourceVersion!=='not supplied'?1:0)});
}
