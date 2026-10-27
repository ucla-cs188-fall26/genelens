import {readLosslessJSONObject,readLosslessJSONArray} from './lossless-json-object.js';
import {patchLosslessJSONPath} from './lossless-json-path.js';
function editArray(input,key,operation,value,index){
 const object=readLosslessJSONObject(input),matches=object.entries.filter(entry=>entry.key===key);if(matches.length!==1)throw Error('The original '+key+' array is missing or ambiguous.');const span=matches[0],raw=input.slice(span.start,span.end),array=readLosslessJSONArray(raw);let next;
 if(operation==='append'){const close=raw.lastIndexOf(']');next=raw.slice(0,close)+(array.entries.length?',':'')+JSON.stringify(value)+raw.slice(close);}
 else{const item=array.entries[index],following=array.entries[index+1],previous=array.entries[index-1];if(!item)throw Error('Choose an exact original occurrence.');next=following?raw.slice(0,item.start)+raw.slice(following.start):previous?raw.slice(0,previous.end)+raw.slice(item.end):raw.slice(0,item.start)+raw.slice(item.end);}
 return input.slice(0,span.start)+next+input.slice(span.end);
}
/** Preserve original positional read-weight association; never invent weights. */
export function editHaplotypeReadMembership(input,operation,{sequence,weight,index}={}){
 try{
  const object=readLosslessJSONObject(input),readFields=object.entries.filter(entry=>entry.key==='reads'),weightFields=object.entries.filter(entry=>entry.key==='weights');if(readFields.length>1||weightFields.length>1)throw Error('Duplicate reads or weights fields are ambiguous; repair Advanced JSON first.');const reads=object.model.reads;if(readFields.length&& !Array.isArray(reads))throw Error('The original reads field must be an array.');
  const weighted=weightFields.length&&object.model.weights!==null,weights=object.model.weights;if(weighted&&(!Array.isArray(weights)||!Array.isArray(reads)||weights.length!==reads.length||weights.some(value=>value!==null&&(typeof value!=='number'||!Number.isFinite(value)))))throw Error('This paired membership editor requires one finite numeric or explicit null weight per original read. Review or complete the original weights array in Advanced JSON; no associations are inferred.');
  if(operation==='append'){
   if(object.entries.filter(entry=>entry.key==='loci').length!==1||!Number.isSafeInteger(object.model.loci)||object.model.loci<1||object.model.loci>300)throw Error('Supply one explicit loci value from 1 to 300 before appending an observed read.');if(typeof sequence!=='string'||! /^[01-]+$/.test(sequence)||sequence.length!==object.model.loci)throw Error('The observed read must use 0/1/- at every explicitly declared locus.');if((reads?.length??0)>=1000)throw Error('The original haplotype solver supports at most 1000 observed reads.');
   let nextWeight;if(weighted){if(typeof weight!=='string'||! /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(weight.trim())||!Number.isFinite(Number(weight)))throw Error('Enter an explicit finite weight for the appended read.');nextWeight=Number(weight);}else if(typeof weight==='string'&&weight.trim())throw Error('Unweighted input retains its omitted or null weights. Supply an explicit matching original weights array before adding a weighted read.');
   let next=readFields.length?editArray(input,'reads','append',sequence):patchLosslessJSONPath(input,['reads'],[sequence]);if(weighted)next=editArray(next,'weights','append',nextWeight);return {ok:true,text:next};
  }
  if(operation!=='remove')throw Error('Choose an explicit observed read membership action.');if(!Array.isArray(reads)||!Number.isSafeInteger(index)||index<0||index>=reads.length)throw Error('Choose an exact original observed read occurrence.');if(reads.length<=1)throw Error('Keep at least one observed read for the existing haplotype solver.');let next=editArray(input,'reads','remove',null,index);if(weighted)next=editArray(next,'weights','remove',null,index);return {ok:true,text:next};
 }catch(error){return {ok:false,text:input,error:error.message};}
}
