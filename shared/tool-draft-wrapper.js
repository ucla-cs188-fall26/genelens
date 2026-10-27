import {readLosslessJSONObject} from './lossless-json-object.js';
const intentKey='_biolensDraftIntent';
export function readToolDraftIntent(wrapper){
 const value=wrapper?.[intentKey];
 if(value===undefined)return 'unclassified';
 return value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(key=>['version','origin'].includes(key))&&value.version===1&&['user-edit','automatic','unclassified'].includes(value.origin)?value.origin:'unknown';
}
function patch(text,key,value){
 const object=readLosslessJSONObject(text),matches=object.entries.filter(entry=>entry.key===key);
 if(matches.length>1)throw Error('Original local field has an ambiguous '+key+' key; stored bytes remain unchanged.');
 const next=JSON.stringify(value);if(next===undefined)throw Error('Local field requires explicit JSON data.');
 if(!matches.length)return text.slice(0,object.close)+(object.entries.length?',':'')+JSON.stringify(key)+':'+next+text.slice(object.close);
 const span=matches[0];return text.slice(0,span.start)+next+text.slice(span.end);
}
/** Change only owned wrapper fields; unknown values and duplicate unknown keys
 * retain their literal bytes. No scientific value or ownership is duplicated. */
export function updateToolDraftWrapper(original,{version,value,updatedAt,intent}){
 let text=original??'{}';const wrapper=readLosslessJSONObject(text).model;
 if((wrapper.version!==undefined&&wrapper.version!==version)||readToolDraftIntent(wrapper)==='unknown')throw Error('Original local draft wrapper or intent is unsupported; stored bytes remain unchanged.');
 for(const [key,next]of Object.entries({version,value,updatedAt}))text=patch(text,key,next);
 if(['user-edit','automatic','unclassified'].includes(intent))text=patch(text,intentKey,{version:1,origin:intent});
 return text;
}
