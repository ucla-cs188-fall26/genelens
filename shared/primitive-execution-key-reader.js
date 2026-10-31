import {localDependencyObject,localDependencyKey,localExecutionKey} from './automatic-analysis.js';
const prototypeJSONHook=prototype=>{
 const descriptor=Object.getOwnPropertyDescriptor(prototype,'toJSON');
 return !!descriptor&&(Object.hasOwn(descriptor,'get')||typeof descriptor.value==='function');
};

/** Two last-value slots cache immutable primitive DNA strings, never scientific
 * object identity. All other fields are serialized on every read, including
 * mutable ranges, settings, maps, profiles and toJSON-bearing nested values.
 * Output remains byte-identical to the existing double-encoded key protocol.
 */
export function createPrimitiveExecutionKeyReader(options){
 const slots={sequence:null,reference:null},counts={sequence:0,reference:0};
 const encode=(name,value)=>{
  // Wrapping the value preserves JSON's property-name argument to toJSON.
  const raw=JSON.stringify({[name]:value}).slice(1,-1);
  return {raw,escaped:JSON.stringify(raw).slice(1,-1)};
 };
 const read=(input,executionOnly=false)=>{
  // Prototype-wide JSON hooks can observe the wrapper itself. Preserve their
  // semantics with the untouched oracle, not a fragment-based approximation.
  if(prototypeJSONHook(Object.prototype)||prototypeJSONHook(Array.prototype))return executionOnly?localExecutionKey(input):{dependencyKey:localDependencyKey(input),executionKey:localExecutionKey(input)};
  // Both readers share the full ordered dependency construction.
  const fields=localDependencyObject(input);
  const fragments=[];
  for(const [name,value]of Object.entries(fields)){
   let fragment;
   if(Object.hasOwn(slots,name)&&typeof value==='string'){
    if(slots[name]?.value===value)fragment=slots[name];
    else{fragment={value,...encode(name,value)};slots[name]=fragment;counts[name]++;}
   }else{if(Object.hasOwn(slots,name))slots[name]=null;fragment=encode(name,value);}
   if(fragment.raw)fragments.push(fragment);
  }
  // Most mounted callers consume only the execution key. Do not construct a
  // second full DNA-bearing string just to discard it; read() retains its
  // original complete result, ordering and cache behavior.
  const dependencyKey=executionOnly?undefined:'{'+fragments.map(fragment=>fragment.raw).join(',')+'}';
  // Serialize the control value at array index 1, as in the original oracle.
  // This also retains array semantics for undefined/functions/nonfinite values.
  const controls=JSON.stringify([null,input.settings?.layers||{}]).slice(6,-1);
  const executionKey='["{'+fragments.map(fragment=>fragment.escaped).join(',')+'}",'+controls+']';
  return executionOnly?executionKey:{dependencyKey,executionKey};
 };
 const output={read:input=>read(input),readExecutionKey:input=>read(input,true),diagnostics:()=>({primitiveEncodings:{...counts},retainedSlots:Object.values(slots).filter(Boolean).length})};
 // Optional cleanup mechanism only. The original/default API stays unchanged;
 // admitted input constructors prepay and own this additional control closure.
 if(options?.clearable===true)output.clear=()=>{slots.sequence=null;slots.reference=null;};
 return output;
}
