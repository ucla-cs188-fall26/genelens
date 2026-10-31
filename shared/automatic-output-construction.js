import {runConstructionFrame,runConstructionField,finishRunConstructionFrame} from '../src/run-construction-bounds.js';

export const AUTOMATIC_OUTPUT_PROTOCOL='biolens-automatic-main-output/1';
const own=Object.getOwnPropertyDescriptor,keys=Reflect.ownKeys,prototype=Object.getPrototypeOf;
const unsupported=()=>Object.assign(Error('Original automatic output has unsupported structured data.'),{name:'UnpreparableInputError'});
/** Accounting only; no source registration or authority. The actual Worker
 * boundary runs this before offering its body; main verifies the admitted copy.
 * Original references/aliases, undefined and numeric values are not rewritten. */
export function* automaticOutputConstructionWork(value,{workQuantum=2048,isCurrent=()=>true,freeze=false,onContainer,onContainerCounts}={}){
 if(!Number.isSafeInteger(workQuantum)||workQuantum<1||workQuantum>2048||typeof isCurrent!=='function'||onContainer!==undefined&&typeof onContainer!=='function'||onContainerCounts!==undefined&&typeof onContainerCounts!=='function')throw TypeError('Original bounded work quantum and current predicate required.');
 const seen=new WeakSet(),frames=[];let operations=0,root;
 const check=()=>{if(isCurrent()!==true)throw new DOMException('Automatic output construction retired.','AbortError');};
 const enter=(node,parent)=>{
  if(!node||typeof node!=='object')throw unsupported();
  const array=Array.isArray(node),proto=prototype(node);if(array?proto!==Array.prototype:proto!==Object.prototype&&proto!==null)throw unsupported();
  const names=keys(node);if(names.some(key=>typeof key!=='string'))throw unsupported();
  if(array){const length=own(node,'length')?.value;if(!Number.isSafeInteger(length)||length<0||names.length!==length+1||names.at(-1)!=='length')throw unsupported();}
  seen.add(node);const frame=runConstructionFrame(node,names,parent,!parent);frames.push(frame);onContainer?.(node);check();return frame;
 };
 check();root=enter(value,null);
 while(frames.length){
  check();const frame=frames.at(-1);
  if(frame.index===frame.keys.length){finishRunConstructionFrame(frame);onContainerCounts?.(frame.value,frame.keys.length,frame.keyUnits);if(freeze)Object.freeze(frame.value);frames.pop();continue;}
  const key=frame.keys[frame.index++],descriptor=own(frame.value,key);if(!descriptor||!Object.hasOwn(descriptor,'value'))throw unsupported();
  const field=descriptor.value,type=typeof field;if(type==='function'||type==='symbol'||type==='bigint')throw unsupported();
  runConstructionField(frame,key,field);
  if(field&&type==='object'&&!seen.has(field))enter(field,frame);
  if(++operations===workQuantum){operations=0;yield Object.freeze({phase:'automatic-output-construction',work:workQuantum});}
 }
 check();return finishRunConstructionFrame(root);
}
