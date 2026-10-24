import {jsonObjectSourceSpans} from './json-object-source-spans.js';
import {projectTissuePreparation} from './tissue-preparation-presentation.js';
const definitions=[
 {key:'budget',label:'Budget',unit:'model cost units',hint:'Producer default when omitted: 1500.'},
 {key:'max_tissues',label:'Maximum tissue count',unit:'count',hint:'Producer default when omitted: 2.'},
 {key:'max_invasiveness',label:'Maximum invasiveness',unit:'model units',hint:'Producer default when omitted: 5.'},
 {key:'max_turnaround',label:'Maximum turnaround',unit:'model units',hint:'Producer default when omitted: 30.'}
];
const additional=[
 {key:'depth_options',label:'Depth options',type:'array',hint:'Producer default when omitted: [30,50,100,200,500].'},
 {key:'cost_per_million',label:'Cost per million',hint:'Producer default when omitted: 3.'},
 {key:'detection_model',label:'Detection model',type:'enum',choices:['poisson','negative_binomial','sigmoid'],hint:'Producer default when omitted: negative_binomial.'},
 ...[['dispersion',5],['sigmoid_scale',5],['splice_read_multiplier',2],['ase_read_multiplier',1.5],['usable_read_fraction',0.03],['coverage_grid',20],['cost_penalty',0],['invasiveness_penalty',0],['turnaround_penalty',0],['risk_penalty',0],['robustness_sigma',0],['seed',42],['time_limit',15]].map(([key,value])=>({key,label:key.replaceAll('_',' '),hint:`Producer default when omitted: ${value}.`}))
];
const methods=['exact','milp','blood_only','fibroblast_only','muscle_only','highest_expression','cheapest','deepest_single','equal_split','greedy'];
const methodDefinition={key:'$method',label:'Optimization method',type:'enum',choices:methods,hint:'Producer default when omitted: exact.'};
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
function errorFor(key,value,method){
 if(key==='$method')return methods.includes(value)?null:'Choose an existing optimization method.';
 if(key==='detection_model')return additional.find(field=>field.key===key).choices.includes(value)?null:'Choose an existing detection model.';
 if(key==='depth_options')return Array.isArray(value)&&value.length>0&&value.every(item=>typeof item==='number'&&Number.isFinite(item)&&item>0)&&new Set(value).size===value.length?null:'Supply a nonempty JSON array of distinct finite positive depths.';
 if(key==='seed')return Number.isSafeInteger(value)&&value>=0?null:'Ordinary seed editing requires a nonnegative exactly representable integer; retain other RNG representations in Advanced JSON.';
 if(key==='coverage_grid')return typeof value==='number'&&Number.isFinite(value)&&(method!=='milp'||Number.isInteger(value)&&value>=2&&value<=200)?null:'MILP coverage grid must be an integer from 2 through 200.';
 if(['dispersion','sigmoid_scale','splice_read_multiplier','ase_read_multiplier','usable_read_fraction','time_limit'].includes(key))return typeof value==='number'&&Number.isFinite(value)&&value>0?null:'Enter a finite positive value.';
 if(typeof value!=='number'||!Number.isFinite(value)||value<0)return 'Enter a finite nonnegative value.';
 if(key==='max_tissues'&&!Number.isSafeInteger(value))return 'Maximum tissue count must be an exactly representable whole number.';
 return null;
}
export function readTissuePreparationInputFields(raw,options={}){
 const presentation=projectTissuePreparation(raw,options.complete?{additionalKeys:additional.map(field=>field.key)}:{});
 if(presentation.status!=='ready')return {ok:false,error:presentation.error,fields:[],presentation};
 const prepare=(definition,field)=>{
  const error=field.provided?errorFor(field.key,field.value,presentation.method?.value):null;
  return {...definition,...field,unit:definition.unit||'model parameter',sourceValue:field.value,value:definition.type==='array'&&Array.isArray(field.value)?JSON.stringify(field.value):field.value,advancedOnly:!!error&&(field.key==='seed'||definition.type==='enum'),insertionPath:field.path||(field.key==='$method'?['method']:presentation.shape==='patient'?['patient',field.key]:[field.key]),error};
 };
 return {ok:true,presentation,fields:[...definitions,...(options.complete?additional:[])].map(definition=>prepare(definition,[...presentation.effectiveFields,...(presentation.additionalFields||[])].find(field=>field.key===definition.key))),...(options.complete?{method:prepare(methodDefinition,presentation.method)}:{})};
}
export function patchTissuePreparationField(text,key,draft,options={}){
 try{
  const definition=[...definitions,...(options.complete?[...additional,methodDefinition]:[])].find(field=>field.key===key);
  if(!definition)throw Error('This field is not part of common tissue preparation.');
  const value=JSON.parse(text);if(!object(value))throw Error('Original input must be an object.');
  const root=jsonObjectSourceSpans(text,text.indexOf('{'));
  const unique=name=>{const matches=root.entries.filter(entry=>entry.key===name);if(matches.length>1)throw Error(`Duplicate ${name} is ambiguous; repair Advanced JSON first.`);return matches[0];};
  const patient=unique('patient'),config=unique('config');
  if(patient&&!object(value.patient)||config&&!object(value.config))throw Error('Explicit patient/config containers must be objects; original JSON retained.');
  const rootMethod=key==='$method',sourceKey=rootMethod?'method':key;
  const override=!rootMethod&&config&&Object.hasOwn(value.config,key),entry=rootMethod?null:override?config:patient,base=rootMethod?value:override?value.config:patient?value.patient:value;
  const spans=entry?jsonObjectSourceSpans(text,entry.start):root,matches=spans.entries.filter(entry=>entry.key===sourceKey);
  if(matches.length>1)throw Error('Duplicate active field is ambiguous; repair Advanced JSON first.');
  let number=draft;
  if(definition.type==='array'){
   try{number=JSON.parse(draft);}catch{throw Error('Finish a valid JSON depth array before committing.');}
  }else if(definition.type!=='enum'&&typeof draft==='string'){
   if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(draft.trim()))throw Error('Finish a valid numeric draft before committing.');
   number=Number(draft);
  }
  const error=errorFor(key,number,value.method);if(error)throw Error(error);
  const path=rootMethod?['method']:override?['config',key]:patient?['patient',key]:[key];
  if(matches.length&&(Object.is(base[sourceKey],number)||definition.type==='array'&&JSON.stringify(base[sourceKey])===JSON.stringify(number)))return {ok:true,text,value:number,path};
  const encoded=JSON.stringify(number),next=matches.length?text.slice(0,matches[0].start)+encoded+text.slice(matches[0].end):text.slice(0,spans.close)+(spans.entries.length?',':'')+JSON.stringify(sourceKey)+':'+encoded+text.slice(spans.close);
  return {ok:true,text:next,value:number,path};
 }catch(error){return {ok:false,text,error:error.message};}
}
