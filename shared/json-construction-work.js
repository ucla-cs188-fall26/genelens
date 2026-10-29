import {projectionWorkControl} from './projection-work.js';

// Pure accounting only: this function grants NO source authority or allocation
// admission. Actual producers must hold their original source and census grant
// before entering; one native own-key enumeration is still a separate timing gap.
export function* jsonConstructionWork(value,options={}){
 const control=projectionWorkControl(options),counts={bytes:0,objects:0,arrays:0,scalars:0,stringUnits:0,totalOwnKeys:0,totalOwnKeyUnits:0,maxOwnStringKeys:0,maxOwnKeyUnits:0,maxDepth:0},frames=[],path=new WeakSet();
 const invalid=()=>Object.assign(Error('Expected owned plain JSON construction data.'),{name:'UnpreparableInputError'});
 function* stringBytes(text){let bytes=2;for(let index=0;index<text.length;index++){const code=text.charCodeAt(index);if(code===34||code===92)bytes+=2;else if(code<32)bytes+=code===8||code===9||code===10||code===12||code===13?2:6;else if(code<128)bytes++;else if(code<2048)bytes+=2;else if(code>=0xD800&&code<=0xDBFF){const next=text.charCodeAt(index+1);if(next>=0xDC00&&next<=0xDFFF){bytes+=4;index++;const extra=control.step('json-construction-string');if(extra)yield extra;}else bytes+=6;}else if(code>=0xDC00&&code<=0xDFFF)bytes+=6;else bytes+=3;const marker=control.step('json-construction-string');if(marker)yield marker;}return bytes;}
 function enter(item,depth){
  if(item===undefined||item===null||typeof item==='boolean'||typeof item==='number'||typeof item==='string'){counts.scalars++;if(typeof item==='string')counts.stringUnits+=item.length;return false;}
  if(!item||typeof item!=='object'||path.has(item))throw invalid();const array=Array.isArray(item),parent=Object.getPrototypeOf(item);if(array?parent!==Array.prototype:parent!==Object.prototype&&parent!==null)throw invalid();
  const names=Reflect.ownKeys(item);
  if(array){const length=Object.getOwnPropertyDescriptor(item,'length')?.value;if(!Number.isSafeInteger(length)||length<0||names.length!==length+1||names.at(-1)!=='length')throw invalid();counts.arrays++;}else counts.objects++;
  counts.bytes+=2;counts.maxDepth=Math.max(counts.maxDepth,depth);path.add(item);frames.push({value:item,names,index:0,array,depth,items:0,keyUnits:0,recordedKeys:0});return true;
 }
 function* primitive(item){if(typeof item==='string')counts.bytes+=yield* stringBytes(item);else if(item===undefined||item===null||typeof item==='number'&&!Number.isFinite(item))counts.bytes+=4;else if(typeof item==='boolean')counts.bytes+=item?4:5;else counts.bytes+=String(item).length;}
 control.check();if(value===undefined)throw invalid();if(!enter(value,1))yield* primitive(value);
 while(frames.length){const marker=control.step('json-construction-field');if(marker)yield marker;const frame=frames.at(-1);if(frame.index===frame.names.length){counts.maxOwnKeyUnits=Math.max(counts.maxOwnKeyUnits,frame.keyUnits);counts.maxOwnStringKeys=Math.max(counts.maxOwnStringKeys,frame.recordedKeys);path.delete(frame.value);frames.pop();continue;}const key=frame.names[frame.index++];if(typeof key!=='string')throw invalid();const field=Object.getOwnPropertyDescriptor(frame.value,key);if(!field||!Object.hasOwn(field,'value')||!field.enumerable&&!(frame.array&&key==='length'))throw invalid();if(!frame.array&&field.value===undefined)continue;frame.keyUnits+=key.length;counts.totalOwnKeyUnits+=key.length;counts.totalOwnKeys++;frame.recordedKeys++;if(frame.array&&key==='length')continue;
  if(frame.items++)counts.bytes++;if(!frame.array){counts.stringUnits+=key.length;counts.bytes+=yield* stringBytes(key);counts.bytes++;}if(!enter(field.value,frame.depth+1))yield* primitive(field.value);
 }
 control.check();return Object.freeze(counts);
}
