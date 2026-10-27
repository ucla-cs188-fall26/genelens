import {readLosslessJSONObject,readLosslessJSONArray} from './lossless-json-object.js';
import {patchLosslessJSONPath} from './lossless-json-path.js';
import {dna} from './model.js';
/** Deliberate membership edits only; original oriented read occurrences survive. */
export function editAssemblyReadMembership(input,operation,{sequence,index}={}){
 try{
  const object=readLosslessJSONObject(input),matches=object.entries.filter(entry=>entry.key==='reads');if(matches.length>1)throw Error('Duplicate reads fields are ambiguous; repair Advanced JSON first.');
  if(operation==='append'){
   const read=dna(sequence);if(!matches.length)return {ok:true,text:patchLosslessJSONPath(input,['reads'],[read])};
   const span=matches[0],original=input.slice(span.start,span.end),array=readLosslessJSONArray(original);if(array.entries.length>=16)throw Error('The original assembly solver supports at most 16 oriented reads.');const close=original.lastIndexOf(']'),next=original.slice(0,close)+(array.entries.length?',':'')+JSON.stringify(read)+original.slice(close);return {ok:true,text:input.slice(0,span.start)+next+input.slice(span.end)};
  }
  if(operation!=='remove')throw Error('Choose an explicit read membership action.');if(!matches.length)throw Error('No original read array is supplied.');
  const span=matches[0],original=input.slice(span.start,span.end),array=readLosslessJSONArray(original);if(!Number.isSafeInteger(index)||index<0||index>=array.entries.length)throw Error('Choose an exact original read occurrence.');if(array.entries.length<=1)throw Error('Keep at least one read for the existing assembly solver.');
  const item=array.entries[index],next=array.entries[index+1],previous=array.entries[index-1],updated=next?original.slice(0,item.start)+original.slice(next.start):original.slice(0,previous.end)+original.slice(item.end);return {ok:true,text:input.slice(0,span.start)+updated+input.slice(span.end)};
 }catch(error){return {ok:false,text:input,error:error.message};}
}
