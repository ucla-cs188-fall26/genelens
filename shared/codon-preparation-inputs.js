import {readLosslessJSONObject} from './lossless-json-object.js';
import {patchLosslessJSONPath,readLosslessJSONPath,removeLosslessJSONObjectField} from './lossless-json-path.js';
import {editLosslessArrayField} from './lossless-array-fields.js';
import {dna} from './model.js';
export const standardCodons=Object.freeze([... 'ACGT'].flatMap(a=>[...'ACGT'].flatMap(b=>[...'ACGT'].map(c=>a+b+c))));
export function editCodonPreparation(input,operation,{codon,preference,sequence,index}={}){
 try{
  const object=readLosslessJSONObject(input);
  if(['set-preference','remove-preference'].includes(operation)){
   if(typeof codon!=='string'||! /^[ACGT]{3}$/.test(codon))throw Error('Choose an explicit uppercase standard-code codon.');const matches=object.entries.filter(entry=>entry.key==='frequencies');if(matches.length>1)throw Error('Duplicate supplied preference maps are ambiguous; repair Advanced JSON first.');const original=object.model.frequencies;if(matches.length&&original!==null&&(typeof original!=='object'||Array.isArray(original)))throw Error('The supplied preference map must be an object or explicit null.');
   if(operation==='remove-preference'){if(!matches.length||original===null)return {ok:true,text:input};const raw=readLosslessJSONPath(input,['frequencies']),next=removeLosslessJSONObjectField(raw,codon),span=matches[0];return {ok:true,text:input.slice(0,span.start)+next+input.slice(span.end)};}
   if(typeof preference!=='string'||! /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(preference.trim())||!Number.isFinite(Number(preference)))throw Error('Finish an explicit finite supplied preference coefficient.');const value=Number(preference);return {ok:true,text:!matches.length||original===null?patchLosslessJSONPath(input,['frequencies'],{[codon]:value}):patchLosslessJSONPath(input,['frequencies',codon],value)};
  }
  if(!['append-forbidden','set-forbidden','remove-forbidden'].includes(operation))throw Error('Choose an explicit codon preparation action.');let value;if(operation!=='remove-forbidden'){value=dna(sequence);if(value.length>12)throw Error('The original codon optimizer limits forbidden strings to 12 bases.');}
  return {ok:true,text:editLosslessArrayField(input,'avoidMotifs',operation==='append-forbidden'?'append':operation==='set-forbidden'?'set':'remove',{value,index,create:operation==='append-forbidden',nullAsMissing:operation==='append-forbidden'})};
 }catch(error){return {ok:false,text:input,error:error.message};}
}
