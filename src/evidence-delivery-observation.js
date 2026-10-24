import {readEvidenceProjectionInput} from './evidence-payload-ownership.js';
const invalid=()=>{throw TypeError('Exact owned same-phase finite evidence observations required.');};
function kind(value){if(value===null)return 'null';const type=typeof value;if(type==='number'){if(!Number.isFinite(value))invalid();return type;}if(['string','boolean'].includes(type))return type;if(type!=='object')invalid();if(Array.isArray(value))return 'array';if(![Object.prototype,null].includes(Object.getPrototypeOf(value)))invalid();return 'object';}
function child(context,key){if(context==='root')return key==='features'?'features':key==='rowProvenance'?'origins':key==='retrievals'?'retrievals':'biology';if(context==='features')return 'feature';if(context==='origins')return 'origin';if(context==='retrievals')return 'retrieval';if(context==='feature'&&key==='provenance')return 'provenance';if((context==='origin'||context==='provenance')&&key==='retrievals')return 'retrievals';return 'biology';}
const omitted=(context,key)=>key==='fetchedAt'&&['root','origin','provenance','retrieval'].includes(context);
function originProof(data){
 const origins=data.retrievals,time=value=>value===null||typeof value==='string'&&value.length>0&&value.length<=256;
 if(!Array.isArray(origins)||!origins.length||origins.some(origin=>!time(origin?.fetchedAt)))invalid();
 const known=origin=>origins.some(value=>value.start===origin?.start&&value.end===origin?.end&&value.sourceVersion===origin?.sourceVersion&&value.fetchedAt===origin?.fetchedAt);
 if(Object.hasOwn(data,'fetchedAt')&&(!time(data.fetchedAt)||data.fetchedAt!==origins[0].fetchedAt))invalid();
 if(Object.hasOwn(data,'rowProvenance')){if(!Array.isArray(data.rowProvenance))invalid();for(const origin of data.rowProvenance){if(!known(origin))invalid();if(Object.hasOwn(origin,'retrievals')&&(!Array.isArray(origin.retrievals)||!origin.retrievals.every(known)))invalid();}}
 for(const feature of data.features){const provenance=feature.provenance;if(!Array.isArray(provenance?.retrievals)||!provenance.retrievals.length||!provenance.retrievals.every(known)||provenance.fetchedAt!==provenance.retrievals[0].fetchedAt)invalid();}
}
// The caller pairs only one strictly validated canonical task. Ownership proves
// funded producer association, not matching source permission by itself.
export function sameEvidenceDeliveryObservation({left,right,scope,phase}={}){
 if(!['root','terminal'].includes(phase))invalid();
 for(const value of [left,right]){
  readEvidenceProjectionInput(value?.ownership,value?.data,scope);
  if(phase==='root'?(value.data.status!=='partial'||value.data.completeness?.complete!==false||value.data.truncated!==true):(value.data.completeness?.complete!==true||!['ready','empty','complete'].includes(value.data.status)))invalid();
  originProof(value.data);
 }
 const frames=[],leftPath=new Set(),rightPath=new Set();
 function enter(a,b,context){
  const type=kind(a);if(type!==kind(b))return false;
  if(type!=='object'&&type!=='array')return type==='number'?Object.is(a,b):a===b;
  if(leftPath.has(a)||rightPath.has(b))invalid();let keys;
  if(type==='array'){if(a.length!==b.length)return false;}
  else{keys=Object.keys(a).filter(key=>!omitted(context,key));const other=Object.keys(b).filter(key=>!omitted(context,key));if(keys.length!==other.length||keys.some(key=>!Object.hasOwn(b,key)))return false;}
  leftPath.add(a);rightPath.add(b);frames.push({a,b,context,keys,index:0,length:keys?.length??a.length});return true;
 }
 if(!enter(left.data,right.data,'root'))return false;
 while(frames.length){const frame=frames.at(-1);if(frame.index===frame.length){leftPath.delete(frame.a);rightPath.delete(frame.b);frames.pop();continue;}const key=frame.keys?frame.keys[frame.index++]:frame.index++;if(!enter(frame.a[key],frame.b[key],child(frame.context,key)))return false;}
 return true;
}
