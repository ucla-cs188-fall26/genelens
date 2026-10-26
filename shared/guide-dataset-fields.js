import {readLosslessJSONObject,readLosslessJSONArray} from './lossless-json-object.js';
const kinds=['crispr','minimal-guides','multiplex-crispr','population-crispr'];
function dataset(text,kind,key){
 if(!kinds.includes(kind))throw Error('Choose a registered guide mode.');
 const outer=readLosslessJSONObject(text),matches=outer.entries.filter(entry=>entry.key===key);if(matches.length!==1)throw Error(`Supply one unambiguous ${key} array in Advanced JSON.`);
 const field=matches[0],raw=text.slice(field.start,field.end),array=readLosslessJSONArray(raw);return {outer,field,raw,array};
}
const identity=(key,row)=>key==='targets'&&typeof row==='string'?row:row&&typeof row==='object'&&!Array.isArray(row)?row.id:null;
export function readGuideDatasetFields(text,kind,key){
 try{if(!['targets','candidates'].includes(key))throw Error('Unsupported guide dataset field.');const parsed=dataset(text,kind,key);return {ok:true,rows:parsed.array.model,coverage:parsed.outer.model.coverage};}catch(error){return {ok:false,error:error.message,rows:[]};}
}
/** Exact original array occurrence; no identity rename or derived link changes. */
export function patchGuideDatasetField(text,kind,key,index,field,draft){
 const original=text;
 try{
  if(key==='targets'?field!=='coverage':key!=='candidates'||!['efficiency','offTarget'].includes(field)||kind==='minimal-guides'&&field==='efficiency')throw Error('This dataset field is not editable here.');
  const parsed=dataset(text,kind,key),row=parsed.array.model[index],span=parsed.array.entries[index];if(!Number.isSafeInteger(index)||index<0||!span)throw Error('Choose an exact existing dataset row.');
  const id=identity(key,row);if(typeof id!=='string'||!id||parsed.array.model.filter(value=>identity(key,value)===id).length!==1)throw Error('The row needs a unique string identity; repair Advanced JSON first.');
  if(typeof draft!=='string'||! /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(draft.trim()))throw Error('Finish a valid numeric draft before updating input.');
  const value=Number(draft);if(!Number.isFinite(value))throw Error('Enter a finite supplied value.');if(field==='coverage'&&(!Number.isSafeInteger(value)||value<1))throw Error('Required coverage must be a positive safe whole number.');
  const rowRaw=parsed.raw.slice(span.start,span.end);let nextRow;
  if(typeof row==='string')nextRow=JSON.stringify({id:row,coverage:value});
  else{
   const object=readLosslessJSONObject(rowRaw);if(object.entries.filter(entry=>entry.key==='id').length!==1)throw Error('Duplicate row identity is ambiguous; repair Advanced JSON first.');
   const matches=object.entries.filter(entry=>entry.key===field);if(matches.length>1)throw Error('Duplicate edited row field is ambiguous; repair Advanced JSON first.');if(matches.length&&Object.is(row[field],value))return {ok:true,text};
   const serialized=JSON.stringify(value);nextRow=matches.length?rowRaw.slice(0,matches[0].start)+serialized+rowRaw.slice(matches[0].end):rowRaw.slice(0,object.close)+(object.entries.length?',':'')+JSON.stringify(field)+':'+serialized+rowRaw.slice(object.close);
  }
  const start=parsed.field.start+span.start,end=parsed.field.start+span.end;return {ok:true,text:text.slice(0,start)+nextRow+text.slice(end)};
 }catch(error){return {ok:false,text:original,error:error.message};}
}
