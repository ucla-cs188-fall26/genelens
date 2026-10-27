import {editLosslessArrayField} from './lossless-array-fields.js';
import {readLosslessJSONObject} from './lossless-json-object.js';
import {dna} from './model.js';
/** Deliberate membership edits only; original oriented read occurrences survive. */
export function editAssemblyReadMembership(input,operation,{sequence,index}={}){
 try{
  const object=readLosslessJSONObject(input),matches=object.entries.filter(entry=>entry.key==='reads');if(matches.length>1)throw Error('Duplicate reads fields are ambiguous; repair Advanced JSON first.');
  if(operation==='append'){
   const read=dna(sequence);if(matches.length&&(!Array.isArray(object.model.reads)||object.model.reads.length>=16))throw Error(Array.isArray(object.model.reads)?'The original assembly solver supports at most 16 oriented reads.':'The original reads field must be a JSON array.');return {ok:true,text:editLosslessArrayField(input,'reads','append',{value:read,create:true})};
  }
  if(operation!=='remove')throw Error('Choose an explicit read membership action.');if(!matches.length)throw Error('No original read array is supplied.');
  const reads=object.model.reads;if(!Array.isArray(reads))throw Error('The original reads field must be a JSON array.');if(!Number.isSafeInteger(index)||index<0||index>=reads.length)throw Error('Choose an exact original read occurrence.');if(reads.length<=1)throw Error('Keep at least one read for the existing assembly solver.');return {ok:true,text:editLosslessArrayField(input,'reads','remove',{index})};
 }catch(error){return {ok:false,text:input,error:error.message};}
}
