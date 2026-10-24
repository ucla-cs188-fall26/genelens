import {jsonObjectSourceSpans} from './json-object-source-spans.js';
import {projectTissuePreparation} from './tissue-preparation-presentation.js';
const definitions=[
 {key:'budget',label:'Budget',unit:'model cost units',hint:'Producer default when omitted: 1500.'},
 {key:'max_tissues',label:'Maximum tissue count',unit:'count',hint:'Producer default when omitted: 2.'},
 {key:'max_invasiveness',label:'Maximum invasiveness',unit:'model units',hint:'Producer default when omitted: 5.'},
 {key:'max_turnaround',label:'Maximum turnaround',unit:'model units',hint:'Producer default when omitted: 30.'}
];
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
function errorFor(key,value){
 if(typeof value!=='number'||!Number.isFinite(value)||value<0)return 'Enter a finite nonnegative value.';
 if(key==='max_tissues'&&!Number.isSafeInteger(value))return 'Maximum tissue count must be an exactly representable whole number.';
 return null;
}
export function readTissuePreparationInputFields(raw){
 const presentation=projectTissuePreparation(raw);
 if(presentation.status!=='ready')return {ok:false,error:presentation.error,fields:[],presentation};
 return {ok:true,presentation,fields:definitions.map(definition=>{
  const field=presentation.effectiveFields.find(field=>field.key===definition.key);
  return {...definition,...field,insertionPath:field.path||(presentation.shape==='patient'?['patient',field.key]:[field.key]),error:field.provided?errorFor(field.key,field.value):null};
 })};
}
export function patchTissuePreparationField(text,key,draft){
 try{
  if(!definitions.some(field=>field.key===key))throw Error('This field is not part of common tissue preparation.');
  const value=JSON.parse(text);if(!object(value))throw Error('Original input must be an object.');
  const root=jsonObjectSourceSpans(text,text.indexOf('{'));
  const unique=name=>{const matches=root.entries.filter(entry=>entry.key===name);if(matches.length>1)throw Error(`Duplicate ${name} is ambiguous; repair Advanced JSON first.`);return matches[0];};
  const patient=unique('patient'),config=unique('config');
  if(patient&&!object(value.patient)||config&&!object(value.config))throw Error('Explicit patient/config containers must be objects; original JSON retained.');
  const override=config&&Object.hasOwn(value.config,key),entry=override?config:patient,base=override?value.config:patient?value.patient:value;
  const spans=entry?jsonObjectSourceSpans(text,entry.start):root,matches=spans.entries.filter(entry=>entry.key===key);
  if(matches.length>1)throw Error('Duplicate active field is ambiguous; repair Advanced JSON first.');
  let number=draft;
  if(typeof draft==='string'){
   if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(draft.trim()))throw Error('Finish a valid numeric draft before committing.');
   number=Number(draft);
  }
  const error=errorFor(key,number);if(error)throw Error(error);
  const path=override?['config',key]:patient?['patient',key]:[key];
  if(matches.length&&Object.is(base[key],number))return {ok:true,text,value:number,path};
  const encoded=JSON.stringify(number),next=matches.length?text.slice(0,matches[0].start)+encoded+text.slice(matches[0].end):text.slice(0,spans.close)+(spans.entries.length?',':'')+JSON.stringify(key)+':'+encoded+text.slice(spans.close);
  return {ok:true,text:next,value:number,path};
 }catch(error){return {ok:false,text,error:error.message};}
}
