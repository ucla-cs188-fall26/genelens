import {localDependencyObject,localDependencyKey,localExecutionKey} from './automatic-analysis.js';

/** Candidate only: not connected to a production call site.
 * Two last-value slots cache immutable primitive DNA strings, never scientific
 * object identity. All other fields are serialized on every read, including
 * mutable ranges, settings, maps, profiles and toJSON-bearing nested values.
 * Output remains byte-identical to the existing double-encoded key protocol.
 */
export function createPrimitiveExecutionKeyReader(){
 const slots={sequence:null,reference:null},counts={sequence:0,reference:0};
 const encode=(name,value)=>{
  // Wrapping the value preserves JSON's property-name argument to toJSON.
  const raw=JSON.stringify({[name]:value}).slice(1,-1);
  return {raw,escaped:JSON.stringify(raw).slice(1,-1)};
 };
 const read=input=>{
  // Prototype-wide JSON hooks can observe the wrapper itself. Preserve their
  // semantics with the untouched oracle, not a fragment-based approximation.
  if(typeof Object.prototype.toJSON==='function'||typeof Array.prototype.toJSON==='function')return {dependencyKey:localDependencyKey(input),executionKey:localExecutionKey(input)};
  // The oracle and candidate share the full ordered dependency construction.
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
  const dependencyKey='{'+fragments.map(fragment=>fragment.raw).join(',')+'}';
  // Serialize the control value at array index 1, as in the original oracle.
  // This also retains array semantics for undefined/functions/nonfinite values.
  const controls=JSON.stringify([null,input.settings?.layers||{}]).slice(6,-1);
  const executionKey='["{'+fragments.map(fragment=>fragment.escaped).join(',')+'}",'+controls+']';
  return {dependencyKey,executionKey};
 };
 return {read,diagnostics:()=>({primitiveEncodings:{...counts},retainedSlots:Object.values(slots).filter(Boolean).length})};
}
