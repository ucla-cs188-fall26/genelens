import {optimizationExecutionContext} from './optimization-source.js';
export const OPTIMIZATION_INVOCATION_SCHEMA='biolens-optimization-invocation/1';
export const OPTIMIZATION_INVOCATION_LIMITS=Object.freeze({bytes:4194304,depth:32,nodes:200000});
// Strict JSON snapshot: do not run accessors/toJSON or coerce source identities.
export function boundedOptimizationInvocation(value){
 let nodes=0,characters=0;const ancestors=new Set();
 function copy(item,depth=0){
  if(++nodes>OPTIMIZATION_INVOCATION_LIMITS.nodes||depth>OPTIMIZATION_INVOCATION_LIMITS.depth)throw new Error('Optimization invocation exceeds its structural bound.');
  if(typeof item==='string'){characters+=item.length;if(characters>OPTIMIZATION_INVOCATION_LIMITS.bytes)throw new Error('Optimization invocation exceeds its size bound.');return item;}
  if(item===null||typeof item==='boolean'||typeof item==='number'&&Number.isFinite(item))return item;
  if(!item||typeof item!=='object'||ancestors.has(item)||!Array.isArray(item)&&![Object.prototype,null].includes(Object.getPrototypeOf(item)))throw new Error('Optimization invocation must contain finite acyclic JSON data.');
  ancestors.add(item);const result=Array.isArray(item)?[]:{};
  for(const key of Object.keys(item)){
   const descriptor=Object.getOwnPropertyDescriptor(item,key);if(!descriptor||!('value' in descriptor))throw new Error('Optimization invocation accessors are unsupported.');
   if(descriptor.value===undefined&&!Array.isArray(item))continue;
   characters+=key.length;if(characters>OPTIMIZATION_INVOCATION_LIMITS.bytes)throw new Error('Optimization invocation exceeds its size bound.');
   Object.defineProperty(result,key,{value:copy(descriptor.value,depth+1),enumerable:true,writable:true,configurable:true});
  }
  ancestors.delete(item);return result;
 }
 const snapshot=copy(value);if(new TextEncoder().encode(JSON.stringify(snapshot)).length>OPTIMIZATION_INVOCATION_LIMITS.bytes)throw new Error('Optimization invocation exceeds its size bound.');return snapshot;
}
export function validOptimizationInvocationPosition(invocation){
 const context=invocation?.context,identity=value=>typeof value==='string'&&value.trim()===value&&value.length>0&&value.length<=256;
 const position=invocation?.schema===OPTIMIZATION_INVOCATION_SCHEMA&&identity(invocation.workspaceId)&&invocation.workspaceId.length<=128&&Number.isSafeInteger(invocation.workspaceRevision)&&invocation.workspaceRevision>=0&&Number.isSafeInteger(invocation.eventCount)&&invocation.eventCount>=0&&(invocation.eventCount===0?invocation.headEventId===null:identity(invocation.headEventId));
 if(!position)return false;
 if(invocation.scope==='scenario')return context===null;
 return invocation.scope==='sequence'&&context&&typeof context==='object'&&!Array.isArray(context)&&identity(context.genome)&&identity(context.chrom)&&Number.isSafeInteger(context.start)&&context.start>=0&&typeof context.sequence==='string'&&context.sequence.length<=100000&&!/[^ACGTRYSWKMBDHVN]/.test(context.sequence)&&typeof context.reference==='string'&&context.reference.length<=100000&&!/[^ACGTRYSWKMBDHVN]/.test(context.reference)&&(context.sequenceRevision===null||context.sequenceRevision&&typeof context.sequenceRevision==='object'&&identity(context.sequenceRevision.id));
}
export function captureOptimizationInvocation({workspaceId,workspaceRevision,state,historyToken,sourceLinked=false}){
 const invocation=boundedOptimizationInvocation({schema:OPTIMIZATION_INVOCATION_SCHEMA,workspaceId,workspaceRevision,eventCount:historyToken?.eventCount,headEventId:historyToken?.headEventId,scope:sourceLinked?'sequence':'scenario',context:sourceLinked?optimizationExecutionContext(state):null});
 if(!validOptimizationInvocationPosition(invocation))throw new Error('Original optimization history position is unavailable.');return invocation;
}
export function isVerifiedOptimizationInvocation(invocation,workspaceId){return validOptimizationInvocationPosition(invocation)&&invocation.workspaceId===workspaceId&&invocation.verification==='authoritative-workspace-history';}
export function optimizationInvocationContext(record){return isVerifiedOptimizationInvocation(record?.invocation,record?.workspaceId)?record.invocation.context:record?.context;}
export function sameOptimizationInvocation(a,b){
 try{
  const left=boundedOptimizationInvocation(a),right=boundedOptimizationInvocation(b);
  if(!validOptimizationInvocationPosition(left)||!validOptimizationInvocationPosition(right))return false;
  const identity=invocation=>{const {verification,...original}=invocation;return original;};
  const canonical=value=>JSON.stringify(value,(_,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([x],[y])=>x.localeCompare(y))):item);
  return canonical(identity(left))===canonical(identity(right));
 }catch{return false;}
}
