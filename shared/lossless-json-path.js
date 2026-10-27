import {readLosslessJSONObject,readLosslessJSONArray} from './lossless-json-object.js';
export function readLosslessJSONPath(text,path){
 if(!path.length)return text;const [key,...rest]=path;let span;
 if(typeof key==='number'){const array=readLosslessJSONArray(text);if(!Number.isSafeInteger(key)||key<0)throw Error('Choose an exact array occurrence.');span=array.entries[key];}
 else{const object=readLosslessJSONObject(text),matches=object.entries.filter(entry=>entry.key===key);if(matches.length!==1)throw Error('The original nested field is missing or ambiguous.');span=matches[0];}
 if(!span)throw Error('The original array occurrence is unavailable.');return readLosslessJSONPath(text.slice(span.start,span.end),rest);
}
export function removeLosslessJSONObjectField(text,key){
 const object=readLosslessJSONObject(text),matches=object.entries.filter(entry=>entry.key===key);if(!matches.length)return text;if(matches.length!==1)throw Error('Duplicate selected field is ambiguous; repair Advanced JSON first.');
 const entry=matches[0],index=object.entries.indexOf(entry),next=object.entries[index+1],previous=object.entries[index-1];
 return next?text.slice(0,entry.keyStart)+text.slice(next.keyStart):previous?text.slice(0,previous.end)+text.slice(entry.end):text.slice(0,entry.keyStart)+text.slice(entry.end);
}
/** Exact original JSON path; duplicate selected object keys never pick a winner. */
export function patchLosslessJSONPath(text,path,value){
 if(!Array.isArray(path)||!path.length)throw Error('Choose an explicit input field.');
 const [key,...rest]=path;
 if(typeof key==='number'){
  const array=readLosslessJSONArray(text),span=array.entries[key];if(!Number.isSafeInteger(key)||key<0||!span)throw Error('The original array occurrence is unavailable.');
  if(!rest.length&&Object.is(array.model[key],value))return text;const next=rest.length?patchLosslessJSONPath(text.slice(span.start,span.end),rest,value):JSON.stringify(value);if(next===undefined)throw Error('The replacement must be explicit JSON data.');return text.slice(0,span.start)+next+text.slice(span.end);
 }
 if(typeof key!=='string')throw Error('Choose an explicit input key.');const object=readLosslessJSONObject(text),matches=object.entries.filter(entry=>entry.key===key);if(matches.length>1)throw Error('Duplicate selected field is ambiguous; repair Advanced JSON first.');
 if(!matches.length){if(rest.length)throw Error('The original nested field is unavailable.');const next=JSON.stringify(value);if(next===undefined)throw Error('The replacement must be explicit JSON data.');return text.slice(0,object.close)+(object.entries.length?',':'')+JSON.stringify(key)+':'+next+text.slice(object.close);}
 const span=matches[0],next=rest.length?patchLosslessJSONPath(text.slice(span.start,span.end),rest,value):JSON.stringify(value);if(next===undefined)throw Error('The replacement must be explicit JSON data.');if(!rest.length&&Object.is(object.model[key],value))return text;return text.slice(0,span.start)+next+text.slice(span.end);
}

/** Replace exact existing path with already serialized JSON, preserving all other bytes. */
export function replaceLosslessJSONPathRaw(text,path,replacement){
 if(!Array.isArray(path)||!path.length||typeof replacement!=='string')throw Error('Choose an explicit existing JSON path and serialized replacement.');JSON.parse(replacement);
 function replace(original,remaining){const [key,...rest]=remaining;let span;if(typeof key==='number'){const array=readLosslessJSONArray(original);if(!Number.isSafeInteger(key)||key<0)throw Error('Choose an exact original occurrence.');span=array.entries[key];}else if(typeof key==='string'){const object=readLosslessJSONObject(original),matches=object.entries.filter(entry=>entry.key===key);if(matches.length!==1)throw Error('The original path is missing or ambiguous.');span=matches[0];}if(!span)throw Error('The original occurrence is unavailable.');const next=rest.length?replace(original.slice(span.start,span.end),rest):replacement;return original.slice(0,span.start)+next+original.slice(span.end);}
 return replace(text,path);
}
