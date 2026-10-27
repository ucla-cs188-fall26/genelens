import {readLosslessJSONObject,readLosslessJSONArray} from './lossless-json-object.js';
import {patchLosslessJSONPath,readLosslessJSONPath,replaceLosslessJSONPathRaw} from './lossless-json-path.js';
/** Exact root-array occurrence editing; callers retain all domain validation. */
export function editLosslessArrayField(input,key,operation,{value,index,create=false,nullAsMissing=false}={}){
 if(Array.isArray(key)){if(!key.length)throw Error('Choose an explicit array path.');if(key.length===1)return editLosslessArrayField(input,key[0],operation,{value,index,create,nullAsMissing});const parent=key.slice(0,-1),raw=readLosslessJSONPath(input,parent),next=editLosslessArrayField(raw,key.at(-1),operation,{value,index,create,nullAsMissing});return replaceLosslessJSONPathRaw(input,parent,next);}
 if(!['append','remove','set'].includes(operation))throw Error('Choose an explicit array occurrence action.');if(operation!=='remove'&&JSON.stringify(value)===undefined)throw Error('Supply explicit JSON data.');const object=readLosslessJSONObject(input),matches=object.entries.filter(entry=>entry.key===key);if(matches.length>1)throw Error('Duplicate selected array field is ambiguous; repair Advanced JSON first.');
 if(!matches.length||nullAsMissing&&object.model[key]===null){if(operation==='append'&&create)return patchLosslessJSONPath(input,[key],[value]);throw Error('The original array is unavailable.');}
 const span=matches[0],raw=input.slice(span.start,span.end),array=readLosslessJSONArray(raw);let next;
 if(operation==='append'){const text=JSON.stringify(value);if(text===undefined)throw Error('Supply explicit JSON data.');const close=raw.lastIndexOf(']');next=raw.slice(0,close)+(array.entries.length?',':'')+text+raw.slice(close);}
 else{if(!Number.isSafeInteger(index)||index<0||index>=array.entries.length)throw Error('Choose an exact original array occurrence.');if(operation==='set')return patchLosslessJSONPath(input,[key,index],value);const item=array.entries[index],following=array.entries[index+1],previous=array.entries[index-1];next=following?raw.slice(0,item.start)+raw.slice(following.start):previous?raw.slice(0,previous.end)+raw.slice(item.end):raw.slice(0,item.start)+raw.slice(item.end);}
 return input.slice(0,span.start)+next+input.slice(span.end);
}
