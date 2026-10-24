import {jsonObjectSourceSpans,jsonArraySourceSpans} from './json-object-source-spans.js';

const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const has=(value,key)=>Object.hasOwn(value,key);
export const tissueCandidateFields=Object.freeze([
 {key:'gene',label:'Supplied gene identifier',type:'string'},
 {key:'prior',label:'Causal prior',defaultHint:'0.1',min:0,max:1},
 {key:'clinical_weight',label:'Clinical utility weight',defaultHint:'1',min:0},
 {key:'abnormality',label:'Abnormality model',type:'enum',choices:Object.freeze(['splicing','expression','allele-specific expression']),defaultHint:'splicing'},
 {key:'min_reads',label:'Detection read threshold',defaultHint:'20',min:1},
 {key:'transcript_abundance',label:'Relative transcript abundance',defaultHint:'1',min:0}
].map(field=>Object.freeze({type:'number',...field})));

function unique(spans,key){
 const entries=spans.entries.filter(entry=>entry.key===key);
 if(entries.length>1)throw Error(`Duplicate ${key} is ambiguous; repair Advanced JSON first.`);
 return entries[0];
}
function parse(raw){
 if(typeof raw!=='string')throw Error('Keep the original JSON text.');
 const input=JSON.parse(raw);if(!object(input))throw Error('Original input must be an object.');
 const root=jsonObjectSourceSpans(raw,raw.indexOf('{'));
 const patient=unique(root,'patient'),config=unique(root,'config');
 if(patient&&!object(input.patient)||config&&!object(input.config))throw Error('Explicit patient/config containers must be objects.');
 const base=patient?input.patient:input,basePath=patient?['patient']:[],baseSpans=patient?jsonObjectSourceSpans(raw,patient.start):root;
 const overridden=!!config&&has(input.config,'candidate_genes');
 const container=overridden?input.config:base,spans=overridden?jsonObjectSourceSpans(raw,config.start):baseSpans;
 const array=unique(spans,'candidate_genes'),path=[...(overridden?['config']:basePath),'candidate_genes'];
 const rows=array?container.candidate_genes:null;
 if(array&&!Array.isArray(rows))throw Error('The effective candidate_genes value is not an array; retain it in Advanced JSON.');
 return {input,root,container,spans,array,path,rows,arraySpans:array?jsonArraySourceSpans(raw,array.start):null,
  shadowedPaths:overridden&&has(base,'candidate_genes')?[[...basePath,'candidate_genes']]:[],expressionSource:has(input,'expression')?'supplied':'simulated-on-run'};
}
function selected(parsed,index){
 if(!Number.isSafeInteger(index)||index<0||!parsed.rows||index>=parsed.rows.length)throw Error('The original candidate row is unavailable.');
 const row=parsed.rows[index];if(!object(row))throw Error('Original candidate is not a record; retain it in Advanced JSON.');
 return {row,spans:jsonObjectSourceSpans(parsed.raw,parsed.arraySpans.entries[index].start)};
}
function attempt(raw,work){try{return work();}catch(error){return {ok:false,text:raw,error:error.message};}}
function numeric(draft){
 if(typeof draft==='number'&&Number.isFinite(draft))return draft;
 if(typeof draft!=='string'||!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(draft.trim()))throw Error('Finish a finite numeric draft.');
 const value=Number(draft);if(!Number.isFinite(value))throw Error('Enter a finite numeric value.');return value;
}
function editedValue(field,draft){
 if(field.type==='string'){if(typeof draft!=='string')throw Error('Ordinary identifier editing requires explicit text; advanced representations remain in JSON.');return draft;}
 if(field.type==='enum'){if(!field.choices.includes(draft))throw Error('Choose a listed abnormality model.');return draft;}
 const value=numeric(draft);
 if(field.min!==undefined&&value<field.min||field.max!==undefined&&value>field.max)throw Error(`Value is outside the original ${field.key} bounds.`);
 return value;
}
function priorTotal(rows){
 let sum=0;
 for(const row of rows){
  if(!object(row))throw Error('Prior aggregate unavailable for an advanced row shape.');
  const original=has(row,'prior')?row.prior:0.1,value=typeof original==='boolean'?Number(original):original;
  if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>1)throw Error('Prior aggregate unavailable; review original advanced prior values.');
  sum+=value;
 }
 if(sum>1+1e-8)throw Error('Effective causal priors, including omitted defaults, must sum to at most one plus the original 1e-8 tolerance.');
}
function identifierAvailable(rows,index,value){
 for(let other=0;other<rows.length;other++)if(other!==index&&object(rows[other])&&rows[other].gene===value)throw Error('Supplied gene identifiers must be unique; rows are not merged.');
}
const dependencyMessage=parsed=>parsed.expressionSource==='supplied'
 ?'Supplied expression records remain unchanged. Adding or renaming a gene can require explicit expression rows for every active feasible tissue; no TPM values are invented. Deletion can leave unused expression rows.'
 :'Expression is omitted. The producer generates synthetic expression from the effective genes and tissues only on explicit Run; no expression records are created by preparation.';

export function readTissueCandidatePreparation(raw,index){
 try{
  const parsed={...parse(raw),raw};let fields=[];
  if(index!==undefined&&index!==null){
   const {row,spans}=selected(parsed,index);
   fields=tissueCandidateFields.map(field=>{
    const provided=has(row,field.key),value=row[field.key],duplicate=spans.entries.filter(entry=>entry.key===field.key).length>1;
    const advancedOnly=provided&&(field.type==='number'?typeof value!=='number':field.type==='string'?typeof value!=='string':!field.choices.includes(value));
    let error=duplicate?'Duplicate selected field is ambiguous; repair Advanced JSON first.':null;
    if(provided&&!advancedOnly&&!error)try{editedValue(field,value);}catch(failure){error=failure.message;}
    return {...field,name:field.key,key:`$candidate:${index}:${field.key}`,provided,value,advancedOnly,error};
   });
  }
  return {ok:true,status:parsed.array?'supplied':'omitted',path:parsed.path,shadowedPaths:parsed.shadowedPaths,rows:parsed.rows,count:parsed.rows?.length??null,fields,expressionSource:parsed.expressionSource,dependency:dependencyMessage(parsed)};
 }catch(error){return {ok:false,status:'unavailable',rows:null,count:null,error:error.message};}
}
function patch(raw,index,key,draft,allowRename=false){return attempt(raw,()=>{
 const parsed={...parse(raw),raw},field=tissueCandidateFields.find(field=>field.key===key);
 if(!field)throw Error('Unknown candidate field.');
 if(key==='gene'&&!allowRename)throw Error('Review an explicit identifier rename and its expression dependencies first.');
 const {row,spans}=selected(parsed,index),entry=unique(spans,key),value=editedValue(field,draft);
 if(key==='gene')identifierAvailable(parsed.rows,index,value);
 if(key==='prior')priorTotal(parsed.rows.map((original,position)=>position===index?{...original,prior:value}:original));
 if(entry&&Object.is(row[key],value))return {ok:true,text:raw,value,path:[...parsed.path,index,key]};
 const encoded=JSON.stringify(value),text=entry?raw.slice(0,entry.start)+encoded+raw.slice(entry.end):raw.slice(0,spans.close)+(spans.entries.length?',':'')+JSON.stringify(key)+':'+encoded+raw.slice(spans.close);
 return {ok:true,text,value,path:[...parsed.path,index,key]};
});}
export function patchTissueCandidateField(raw,index,key,draft){return patch(raw,index,key,draft);}
export function prepareTissueCandidateRename(raw,index,identifier){return attempt(raw,()=>{
 const parsed=parse(raw),result=patch(raw,index,'gene',identifier,true);if(!result.ok)throw Error(result.error);
 return {...result,review:{originalInput:raw,originalIndex:index,message:`Rename original candidate row ${index+1}. ${dependencyMessage(parsed)}`}};
});}
export function prepareTissueCandidateDeletion(raw,index){return attempt(raw,()=>{
 const parsed={...parse(raw),raw};selected(parsed,index);
 if(parsed.rows.length<=1)throw Error('The effective candidate dataset must remain nonempty.');
 const entries=parsed.arraySpans.entries,current=entries[index];
 const start=index===entries.length-1?entries[index-1].end:current.start,end=index<entries.length-1?entries[index+1].start:current.end;
 return {ok:true,text:raw.slice(0,start)+raw.slice(end),review:{originalInput:raw,originalIndex:index,message:`Delete original candidate row ${index+1}; surviving original order and all expression records remain unchanged. ${dependencyMessage(parsed)}`}};
});}
export function appendTissueCandidate(raw,explicitRecord){return attempt(raw,()=>{
 const parsed=parse(raw),row=typeof explicitRecord==='string'?JSON.parse(explicitRecord):explicitRecord;
 if(!object(row)||!has(row,'gene')||typeof row.gene!=='string')throw Error('Supply an explicit ordinary identifier; no example or blank row is generated. Advanced identifiers remain in JSON.');
 for(const field of tissueCandidateFields)if(has(row,field.key))editedValue(field,row[field.key]);
 const rows=parsed.rows||[];identifierAvailable(rows,-1,row.gene);priorTotal([...rows,row]);
 const encoded=typeof explicitRecord==='string'?explicitRecord:JSON.stringify(explicitRecord);let text;
 if(parsed.array)text=raw.slice(0,parsed.arraySpans.close)+(rows.length?',':'')+encoded+raw.slice(parsed.arraySpans.close);
 else text=raw.slice(0,parsed.spans.close)+(parsed.spans.entries.length?',':'')+'"candidate_genes":['+encoded+']'+raw.slice(parsed.spans.close);
 return {ok:true,text,review:{originalInput:raw,message:`${parsed.array?'Append an explicitly supplied candidate.':'Create an explicitly supplied candidate dataset instead of omitted producer examples.'} ${dependencyMessage(parsed)}`}};
});}
