import {jsonObjectSourceSpans,jsonArraySourceSpans} from './json-object-source-spans.js';

const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const has=(value,key)=>Object.hasOwn(value,key);
export const tissueRowFields=Object.freeze([
 {key:'name',label:'Supplied tissue name',type:'string'},
 {key:'invasiveness',label:'Invasiveness',defaultHint:'0'},
 {key:'collection_cost',label:'Collection cost',defaultHint:'0'},
 {key:'preparation_cost',label:'Preparation cost',defaultHint:'100'},
 {key:'feasible',label:'Feasible',type:'boolean',defaultHint:'true'},
 {key:'clinical_risk',label:'Clinical risk',defaultHint:'0'},
 {key:'turnaround',label:'Turnaround',defaultHint:'7'}
].map(field=>Object.freeze({type:'number',...field})));

function unique(spans,key){
 const matches=spans.entries.filter(entry=>entry.key===key);
 if(matches.length>1)throw Error(`Duplicate ${key} is ambiguous; repair Advanced JSON first.`);
 return matches[0];
}
function parse(raw){
 const input=JSON.parse(raw);if(!object(input))throw Error('Original input must be an object.');
 const root=jsonObjectSourceSpans(raw,raw.indexOf('{')),patient=unique(root,'patient'),config=unique(root,'config');
 if(patient&&!object(input.patient)||config&&!object(input.config))throw Error('Explicit patient/config containers must be objects.');
 const base=patient?input.patient:input,basePath=patient?['patient']:[],override=!!config&&has(input.config,'tissues');
 const container=override?input.config:base,spans=override?jsonObjectSourceSpans(raw,config.start):patient?jsonObjectSourceSpans(raw,patient.start):root;
 const array=unique(spans,'tissues'),rows=array?container.tissues:null;
 if(array&&!Array.isArray(rows))throw Error('The effective tissues value is not an array; retain it in Advanced JSON.');
 return {raw,input,spans,array,rows,path:[...(override?['config']:basePath),'tissues'],arraySpans:array?jsonArraySourceSpans(raw,array.start):null,shadowedPaths:override&&has(base,'tissues')?[[...basePath,'tissues']]:[]};
}
function selected(parsed,index){
 if(!Number.isSafeInteger(index)||index<0||!parsed.rows||index>=parsed.rows.length||!object(parsed.rows[index]))throw Error('Original tissue row is unavailable; retain advanced rows in JSON.');
 return {row:parsed.rows[index],spans:jsonObjectSourceSpans(parsed.raw,parsed.arraySpans.entries[index].start)};
}
function valueFor(field,draft){
 if(field.type==='string'){if(typeof draft!=='string')throw Error('Supply an explicit tissue name; advanced names remain in JSON.');return draft;}
 if(field.type==='boolean'){if(typeof draft!=='boolean')throw Error('Choose an explicit boolean feasibility value.');return draft;}
 if(typeof draft==='string'&&!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(draft.trim()))throw Error('Finish a finite numeric draft.');
 const value=typeof draft==='string'?Number(draft):draft;
 if(typeof value!=='number'||!Number.isFinite(value)||value<0)throw Error('Enter a finite nonnegative value.');return value;
}
function available(rows,index,name){
 if(rows.some((row,position)=>position!==index&&object(row)&&row.name===name))throw Error('Supplied tissue names must be unique; original rows are not merged.');
}
const warning=parsed=>has(parsed.input,'expression')?'Supplied expression records remain unchanged. A new or renamed feasible tissue may need explicit expression rows for every candidate gene; no TPM values are invented. Deleted tissues can leave unused expression rows.':'Expression is omitted. Synthetic expression is generated only on explicit Run; preparation creates no observation records.';
const attempt=(raw,work)=>{try{return work();}catch(error){return {ok:false,text:raw,error:error.message};}};
export function readTissueRowPreparation(raw,index){
 try{
  const parsed=parse(raw);let fields=[];
  if(index!==undefined&&index!==null){const {row,spans}=selected(parsed,index);fields=tissueRowFields.map(field=>{
   const provided=has(row,field.key),value=row[field.key],advancedOnly=provided&&typeof value!==(field.type==='string'?'string':field.type==='boolean'?'boolean':'number');
   let error=spans.entries.filter(entry=>entry.key===field.key).length>1?'Duplicate selected field is ambiguous; repair Advanced JSON first.':null;
   if(provided&&!advancedOnly&&!error)try{valueFor(field,value);}catch(failure){error=failure.message;}
   return {...field,name:field.key,key:`$tissue:${index}:${field.key}`,provided,value,advancedOnly,error};
  });}
  return {ok:true,status:parsed.array?'supplied':'omitted',rows:parsed.rows,count:parsed.rows?.length??null,path:parsed.path,shadowedPaths:parsed.shadowedPaths,fields,dependency:warning(parsed)};
 }catch(error){return {ok:false,status:'unavailable',rows:null,count:null,error:error.message};}
}
function patch(raw,index,key,draft,allowRename=false){return attempt(raw,()=>{
 const parsed=parse(raw),field=tissueRowFields.find(field=>field.key===key);if(!field)throw Error('Unknown tissue field.');
 if(key==='name'&&!allowRename)throw Error('Review the supplied tissue rename and expression dependencies first.');
 const {row,spans}=selected(parsed,index),entry=unique(spans,key),value=valueFor(field,draft);if(key==='name')available(parsed.rows,index,value);
 if(entry&&Object.is(row[key],value))return {ok:true,text:raw,value,path:[...parsed.path,index,key]};
 const encoded=JSON.stringify(value),text=entry?raw.slice(0,entry.start)+encoded+raw.slice(entry.end):raw.slice(0,spans.close)+(spans.entries.length?',':'')+JSON.stringify(key)+':'+encoded+raw.slice(spans.close);
 return {ok:true,text,value,path:[...parsed.path,index,key]};
});}
export function patchTissueRowField(raw,index,key,draft){return patch(raw,index,key,draft);}
export function prepareTissueRowRename(raw,index,name){return attempt(raw,()=>{
 const parsed=parse(raw),result=patch(raw,index,'name',name,true);if(!result.ok)throw Error(result.error);
 return {...result,requiresReview:true,warning:warning(parsed),review:{originalInput:raw,originalIndex:index,message:`Rename original tissue row ${index+1}. ${warning(parsed)}`}};
});}
export function prepareTissueRowDeletion(raw,index){return attempt(raw,()=>{
 const parsed=parse(raw);selected(parsed,index);const entries=parsed.arraySpans.entries,current=entries[index];
 const start=index===entries.length-1&&index>0?entries[index-1].end:current.start,end=index<entries.length-1?entries[index+1].start:current.end;
 return {ok:true,text:raw.slice(0,start)+raw.slice(end),requiresReview:true,warning:warning(parsed),review:{originalInput:raw,originalIndex:index,message:`Delete original tissue row ${index+1}; original surviving order remains unchanged. ${warning(parsed)}`}};
});}
export function appendTissueRow(raw,explicitRecord){return attempt(raw,()=>{
 const parsed=parse(raw),row=typeof explicitRecord==='string'?JSON.parse(explicitRecord):explicitRecord;
 if(!object(row)||!has(row,'name')||typeof row.name!=='string')throw Error('Supply an explicit tissue name; no default row is generated.');
 for(const field of tissueRowFields)if(has(row,field.key))valueFor(field,row[field.key]);available(parsed.rows||[],-1,row.name);
 const encoded=typeof explicitRecord==='string'?explicitRecord:JSON.stringify(explicitRecord),text=parsed.array?raw.slice(0,parsed.arraySpans.close)+(parsed.rows.length?',':'')+encoded+raw.slice(parsed.arraySpans.close):raw.slice(0,parsed.spans.close)+(parsed.spans.entries.length?',':'')+'"tissues":['+encoded+']'+raw.slice(parsed.spans.close);
 return {ok:true,text,requiresReview:true,warning:warning(parsed),review:{originalInput:raw,message:`Append an explicitly supplied tissue; omitted fields remain omitted. ${warning(parsed)}`}};
});}
