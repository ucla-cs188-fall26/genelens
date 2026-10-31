import {readLosslessJSONObject} from './lossless-json-object.js';
import {readLosslessJSONPath,patchLosslessJSONPath,removeLosslessJSONObjectField,replaceLosslessJSONPathRaw} from './lossless-json-path.js';

/** One explicit final-state requirement on an original supplied node. */
export function editRegulatoryTargetMembership(input,{nodeIndex,value,remove=false}){
 try{
  const {model}=readLosslessJSONObject(input),nodes=JSON.parse(readLosslessJSONPath(input,['nodes']));
  if(!Array.isArray(nodes)||!Number.isSafeInteger(nodeIndex)||nodeIndex<0||nodeIndex>=nodes.length)throw Error('Choose an existing supplied node.');
  const node=nodes[nodeIndex],id=node?.id,original=readLosslessJSONObject(readLosslessJSONPath(input,['nodes',nodeIndex]));
  if(typeof id!=='string'||!id||nodes.filter(row=>row?.id===id).length!==1||original.entries.filter(entry=>entry.key==='id').length!==1)throw Error('The selected node needs one unique nonempty string identity.');
  const supplied=Object.hasOwn(model,'target'),raw=supplied?readLosslessJSONPath(input,['target']):null,target=supplied?JSON.parse(raw):null;
  if(target!==null&&(typeof target!=='object'||Array.isArray(target)))throw Error('Original final-state requirements must be an object or null. Review Advanced JSON.');
  if(remove){
   if(target===null)return {ok:true,text:input};
   const next=removeLosslessJSONObjectField(raw,id);
   return {ok:true,text:next===raw?input:replaceLosslessJSONPathRaw(input,['target'],next)};
  }
  if(typeof value!=='string'||! /^[01]$/.test(value.trim()))throw Error('Choose an explicit final binary state of 0 or 1.');
  if(target!==null&&Object.hasOwn(target,id))throw Error('This node already has a final-state requirement. Use its existing value control or remove it explicitly.');
  const state=Number(value.trim());
  return {ok:true,text:target===null?patchLosslessJSONPath(input,['target'],{[id]:state}):patchLosslessJSONPath(input,['target',id],state)};
 }catch(error){return {ok:false,text:input,error:error.message};}
}
