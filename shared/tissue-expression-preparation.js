import {jsonObjectSourceSpans,jsonArraySourceSpans} from './json-object-source-spans.js';

const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const has=(value,key)=>Object.hasOwn(value,key);
export const tissueExpressionFields=Object.freeze([
 {key:'gene',label:'Supplied gene identifier',type:'string'},
 {key:'tissue',label:'Supplied tissue name',type:'string'},
 {key:'median_TPM',label:'Median TPM',type:'number'},
 {key:'expression_variability',label:'Expression variability',type:'number'},
 {key:'source',label:'Declared expression source',type:'string'}
].map(field=>Object.freeze(field)));
function unique(spans,key){const matches=spans.entries.filter(entry=>entry.key===key);if(matches.length>1)throw Error(`Duplicate ${key} is ambiguous; repair Advanced JSON first.`);return matches[0];}
function parse(raw){
 const input=JSON.parse(raw);if(!object(input))throw Error('Original input must be an object.');
 const spans=jsonObjectSourceSpans(raw,raw.indexOf('{')),array=unique(spans,'expression'),rows=array?input.expression:null;
 if(array&&!Array.isArray(rows))throw Error('This expression representation remains in Advanced JSON; ordinary row preparation requires an explicit array.');
 return {raw,input,spans,array,rows,arraySpans:array?jsonArraySourceSpans(raw,array.start):null,variabilityColumnPresent:!!rows?.some(row=>object(row)&&has(row,'expression_variability'))};
}
function selected(parsed,index){
 if(!Number.isSafeInteger(index)||index<0||!parsed.rows||index>=parsed.rows.length||!object(parsed.rows[index]))throw Error('Original expression row is unavailable; retain advanced rows in JSON.');
 return {row:parsed.rows[index],spans:jsonObjectSourceSpans(parsed.raw,parsed.arraySpans.entries[index].start)};
}
function valueFor(field,draft){
 if(field.type==='string'){if(typeof draft!=='string')throw Error('Supply explicit text; advanced representations remain in JSON.');return draft;}
 if(typeof draft==='string'&&!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(draft.trim()))throw Error('Finish a finite numeric draft.');
 const value=typeof draft==='string'?Number(draft):draft;
 if(typeof value!=='number'||!Number.isFinite(value)||value<0)throw Error('Enter a finite nonnegative value.');return value;
}
function pairAvailable(rows,index,row){
 if(rows.some((other,position)=>position!==index&&object(other)&&other.gene===row.gene&&other.tissue===row.tissue))throw Error('Duplicate gene/tissue observations are not merged; supply a unique pair.');
}
const warning='Supplied observations remain user-declared, not independently verified. Pair changes or deletion may leave missing expression coverage for candidate genes and feasible tissues. No TPM or replacement observations are invented.';
const variabilityMessage=parsed=>parsed.variabilityColumnPresent?'Variability is a supplied column: each observation needs its own explicit numeric cell; missing cells are not zero.':'The whole variability column is omitted. Only the original model supplies zero on explicit Run; preparation does not create cells.';
const attempt=(raw,work)=>{try{return work();}catch(error){return {ok:false,text:raw,error:error.message};}};
export function readTissueExpressionPreparation(raw,index){
 try{
  const parsed=parse(raw);let fields=[];
  if(index!==undefined&&index!==null){const {row,spans}=selected(parsed,index);fields=tissueExpressionFields.map(field=>{
   const provided=has(row,field.key),value=row[field.key],advancedOnly=provided&&typeof value!==field.type;
   let error=spans.entries.filter(entry=>entry.key===field.key).length>1?'Duplicate selected field is ambiguous; repair Advanced JSON first.':null;
   if(!provided&&field.key==='expression_variability'&&parsed.variabilityColumnPresent)error='Missing variability cell in a supplied column; original model validation will reject this missing value.';
   if(provided&&!advancedOnly&&!error)try{valueFor(field,value);}catch(failure){error=failure.message;}
   return {...field,name:field.key,key:`$expression:${index}:${field.key}`,provided,value,advancedOnly,error};
  });}
  return {ok:true,status:parsed.array?'supplied':'omitted',rows:parsed.rows,count:parsed.rows?.length??null,path:['expression'],fields,variabilityColumnPresent:parsed.variabilityColumnPresent,dependency:warning+' '+variabilityMessage(parsed)};
 }catch(error){return {ok:false,status:'unavailable',rows:null,count:null,error:error.message};}
}
function patch(raw,index,key,draft,allowIdentity=false){return attempt(raw,()=>{
 const parsed=parse(raw),field=tissueExpressionFields.find(field=>field.key===key);if(!field)throw Error('Unknown expression field.');
 if(['gene','tissue'].includes(key)&&!allowIdentity)throw Error('Review an explicit pair change and its coverage dependencies first.');
 const {row,spans}=selected(parsed,index),entry=unique(spans,key),value=valueFor(field,draft);
 if(['gene','tissue'].includes(key))pairAvailable(parsed.rows,index,{...row,[key]:value});
 if(entry&&Object.is(row[key],value))return {ok:true,text:raw,value,path:['expression',index,key]};
 const encoded=JSON.stringify(value),text=entry?raw.slice(0,entry.start)+encoded+raw.slice(entry.end):raw.slice(0,spans.close)+(spans.entries.length?',':'')+JSON.stringify(key)+':'+encoded+raw.slice(spans.close);
 return {ok:true,text,value,path:['expression',index,key]};
});}
export function patchTissueExpressionField(raw,index,key,draft){return patch(raw,index,key,draft);}
export function prepareTissueExpressionIdentity(raw,index,key,draft){return attempt(raw,()=>{
 if(!['gene','tissue'].includes(key))throw Error('Review only the selected original gene/tissue pair.');
 const result=patch(raw,index,key,draft,true);if(!result.ok)throw Error(result.error);
 return {...result,requiresReview:true,warning,review:{originalInput:raw,originalIndex:index,message:`Change original expression row ${index+1} ${key}. ${warning}`}};
});}
export function prepareTissueExpressionDeletion(raw,index){return attempt(raw,()=>{
 const parsed=parse(raw);selected(parsed,index);const entries=parsed.arraySpans.entries,current=entries[index];
 const start=index===entries.length-1&&index>0?entries[index-1].end:current.start,end=index<entries.length-1?entries[index+1].start:current.end;
 return {ok:true,text:raw.slice(0,start)+raw.slice(end),requiresReview:true,warning,review:{originalInput:raw,originalIndex:index,message:`Delete original expression row ${index+1}; remaining original order is unchanged. Empty remains supplied, not synthetic. ${warning}`}};
});}
export function appendTissueExpression(raw,explicitRecord){return attempt(raw,()=>{
 const parsed=parse(raw),row=typeof explicitRecord==='string'?JSON.parse(explicitRecord):explicitRecord;
 if(!object(row)||!has(row,'gene')||!has(row,'tissue')||!has(row,'median_TPM'))throw Error('Supply an explicit gene/tissue pair and TPM; no observation is generated.');
 for(const field of tissueExpressionFields)if(has(row,field.key))valueFor(field,row[field.key]);
 if(parsed.variabilityColumnPresent&&!has(row,'expression_variability'))throw Error('Supply explicit variability for this observation because the original variability column already exists.');
 pairAvailable(parsed.rows||[],-1,row);
 const encoded=typeof explicitRecord==='string'?explicitRecord:JSON.stringify(explicitRecord),text=parsed.array?raw.slice(0,parsed.arraySpans.close)+(parsed.rows.length?',':'')+encoded+raw.slice(parsed.arraySpans.close):raw.slice(0,parsed.spans.close)+(parsed.spans.entries.length?',':'')+'"expression":['+encoded+']'+raw.slice(parsed.spans.close);
 const introduced=has(row,'expression_variability')&&!parsed.variabilityColumnPresent&&parsed.rows?.length?' This introduces a variability column: earlier observations without a cell need explicit values; no missing cells are filled.':'';
 return {ok:true,text,requiresReview:true,warning,review:{originalInput:raw,message:`Append an explicitly supplied observation; undeclared source and variability remain omitted. ${warning}${introduced}`}};
});}
