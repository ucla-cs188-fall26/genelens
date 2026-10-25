const collectors=new WeakMap();
const labels=Object.freeze(['owner','referenceOwner','remoteCurrent','workspaceId','actorId','preferredReceipt','capture','selected','model','sourceKey','modelKey','brand','features']);
const negativeZero={};
const ownValue=(object,key)=>{
 const descriptor=Object.getOwnPropertyDescriptor(object,key);
 return descriptor&&Object.hasOwn(descriptor,'value')?descriptor.value:undefined;
};

// Optional test-only committed identity evidence. Never invoke or expose input
// objects/functions, source predicates, model payloads, or private capabilities.
export function recordTranscriptDependencyInputs(host,inputs){
 try{
  if(!host||ownValue(host,'__BIOLENS_TRANSCRIPT_DEPENDENCY_DIAGNOSTIC__')!==true)return;
  let collector=collectors.get(host);
  if(!collector){
   collector={objects:new WeakMap(),primitives:new Map(),next:1,rows:[],overflow:false};collectors.set(host,collector);
   Object.defineProperty(host,'__BIOLENS_TRANSCRIPT_DEPENDENCY_INPUTS__',{configurable:true,value:Object.freeze({snapshot:()=>({rows:collector.rows.map(row=>({...row,inputs:{...row.inputs}})),overflow:collector.overflow})})});
  }
  if(collector.rows.length>=128){collector.overflow=true;return;}
  const identity=value=>{
   if(value!==null&&['object','function'].includes(typeof value)){
    if(!collector.objects.has(value))collector.objects.set(value,collector.next++);
    return collector.objects.get(value);
   }
   if(typeof value==='string'&&value.length>65536){collector.overflow=true;return 'oversized-primitive';}
   const key=Object.is(value,-0)?negativeZero:value;
   if(!collector.primitives.has(key)){
    if(collector.primitives.size>=128){collector.overflow=true;return 'primitive-overflow';}
    collector.primitives.set(key,collector.next++);
   }
   return collector.primitives.get(key);
  };
  const operation=ownValue(host,'__BIOLENS_TRANSCRIPT_DEPENDENCY_OPERATION__');
  collector.rows.push({index:collector.rows.length+1,operation:typeof operation==='string'&&/^[a-z0-9-]{1,48}$/.test(operation)?operation:'outside',inputs:Object.fromEntries(labels.map(label=>[label,identity(ownValue(inputs,label))]))});
 }catch{/* Optional diagnostics cannot interrupt a committed operation. */}
}
