import {normalizeSequence} from './alphafold.js';
const fields=['type','id','sequence'],types=['dna','rna','protein'];
const whitespace=char=>char===' '||char==='\t'||char==='\n'||char==='\r';
function skip(text,index){while(whitespace(text[index]))index++;return index;}
function stringEnd(text,index){index++;while(index<text.length){if(text[index]==='\\')index+=2;else if(text[index++]==='"')return index;}throw Error('JSON string is incomplete.');}
function valueEnd(text,index){
 if(text[index]==='"')return stringEnd(text,index);
 if(text[index]==='{'||text[index]==='['){let depth=0;while(index<text.length){const char=text[index];if(char==='"'){index=stringEnd(text,index);continue;}if(char==='{'||char==='[')depth++;if(char==='}'||char===']'){depth--;if(depth===0)return index+1;}index++;}throw Error('JSON value is incomplete.');}
 while(index<text.length&&!whitespace(text[index])&&![',',']','}'].includes(text[index]))index++;return index;
}
function properties(text,row){
 const entries=[];let index=skip(text,row.start+1);
 while(text[index]!=='}'){const keyStart=index,keyEnd=stringEnd(text,index),key=JSON.parse(text.slice(index,keyEnd));index=skip(text,keyEnd);index=skip(text,index+1);const start=index,end=valueEnd(text,index);entries.push({key,keyStart,start,end});index=skip(text,end);if(text[index]===',')index=skip(text,index+1);else break;}
 return {entries,close:index};
}
function parsed(text){
 if(typeof text!=='string')throw Error('Keep the partner input as an Advanced JSON text draft.');
 const values=JSON.parse(text);if(!Array.isArray(values))throw Error('Partner input must be a JSON array.');if(values.length>25)throw Error('Provide at most 25 partner chains; repair Advanced JSON without truncating it.');
 if(values.some(value=>!value||typeof value!=='object'||Array.isArray(value)))throw Error('Each partner must remain an object with explicit type and sequence.');
 const rows=[];let index=skip(text,0)+1;index=skip(text,index);
 for(const value of values){const start=index,end=valueEnd(text,index),row={start,end,value};row.properties=properties(text,row);rows.push(row);index=skip(text,end);if(text[index]===',')index=skip(text,index+1);}
 return {rows,close:index};
}
const orderFor=rows=>rows.map((_,index)=>index);
function operate(text,fn){try{const model=parsed(text);return {ok:true,...fn(model)};}catch(error){return {ok:false,text,error:error.message};}}
function rowAt(model,index){if(!Number.isSafeInteger(index)||index<0||index>=model.rows.length)throw Error('The current partner row is unavailable.');return model.rows[index];}
function removeRange(entries,index,key='start'){const entry=entries[index];return index<entries.length-1?{start:entry[key],end:entries[index+1][key]}:index>0?{start:entries[index-1].end,end:entry.end}:{start:entry[key],end:entry.end};}
export function readAF3PartnerFields(text){
 try{const model=parsed(text),rows=model.rows.map((row,index)=>{
  const errors=[],value=row.value;
  for(const key of fields)if(row.properties.entries.filter(entry=>entry.key===key).length>1)errors.push(`Duplicate ${key} is ambiguous; repair Advanced JSON.`);
  if(!types.includes(value.type))errors.push('Choose an explicit DNA, RNA or protein partner type.');
  else try{normalizeSequence(value.sequence,value.type);}catch(error){errors.push(error.message);}
  const effectiveId=value.id||String.fromCharCode(66+index);
  if(typeof effectiveId!=='string'||!/^[A-Z]{1,4}$/.test(effectiveId))errors.push('Chain IDs must be unique uppercase letters, at most four; main chain is A.');
  return {index,type:value.type,id:value.id,idProvided:Object.hasOwn(value,'id'),sequence:value.sequence,effectiveId,errors};
 });
 for(const row of rows)if(row.effectiveId==='A'||rows.filter(other=>other.effectiveId===row.effectiveId).length>1)row.errors.push('Effective chain ID collides with another chain (main chain is A).');
 return {ok:true,rows};
 }catch(error){return {ok:false,error:error.message,rows:[]};}
}
export function patchAF3PartnerField(text,index,key,value){return operate(text,model=>{
 const row=rowAt(model,index);if(!fields.includes(key)||typeof value!=='string')throw Error('Only explicit partner type, ID and sequence strings are editable.');if(key==='type'&&!types.includes(value))throw Error('Choose an explicit DNA, RNA or protein type.');
 for(const field of fields)if(row.properties.entries.filter(entry=>entry.key===field).length>1)throw Error('Duplicate partner field is ambiguous; repair Advanced JSON first.');
 const entries=row.properties.entries,matches=entries.filter(entry=>entry.key===key);let next=text;
 if(key==='id'&&value===''){if(matches.length){const range=removeRange(entries,entries.indexOf(matches[0]),'keyStart');next=text.slice(0,range.start)+text.slice(range.end);}}
 else if(matches.length)next=text.slice(0,matches[0].start)+JSON.stringify(value)+text.slice(matches[0].end);
 else next=text.slice(0,row.properties.close)+(entries.length?',':'')+JSON.stringify(key)+':'+JSON.stringify(value)+text.slice(row.properties.close);
 return {text:next,order:orderFor(model.rows)};
});}
export function addAF3Partner(text,type){return operate(text,model=>{
 if(!types.includes(type))throw Error('Choose an explicit DNA, RNA or protein type.');if(model.rows.length>=25)throw Error('Provide at most 25 partner chains.');
 return {text:text.slice(0,model.close)+(model.rows.length?',':'')+JSON.stringify({type,sequence:''})+text.slice(model.close),order:[...orderFor(model.rows),null]};
});}
export function removeAF3Partner(text,index){return operate(text,model=>{
 rowAt(model,index);const range=removeRange(model.rows,index);return {text:text.slice(0,range.start)+text.slice(range.end),order:orderFor(model.rows).filter(value=>value!==index)};
});}
export function moveAF3Partner(text,index,delta){return operate(text,model=>{
 if(![-1,1].includes(delta))throw Error('Move one partner at a time.');const first=rowAt(model,index),second=rowAt(model,index+delta),order=orderFor(model.rows);[order[index],order[index+delta]]=[order[index+delta],order[index]];
 const replacements=[{...first,raw:text.slice(second.start,second.end)},{...second,raw:text.slice(first.start,first.end)}].sort((a,b)=>b.start-a.start);let next=text;for(const replacement of replacements)next=next.slice(0,replacement.start)+replacement.raw+next.slice(replacement.end);
 return {text:next,order};
});}
