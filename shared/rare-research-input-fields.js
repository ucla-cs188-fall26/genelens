import {jsonObjectSourceSpans as objectSpans} from './json-object-source-spans.js';
const fields=Object.freeze([
 {key:'cases',label:'Simulated cases',unit:'cases',hint:'Simulator default when omitted: 1000.'},
 {key:'months',label:'Simulation duration',unit:'months',hint:'Simulator default when omitted: 12 months.'},
 {key:'capacity',label:'Analyst capacity per month',unit:'analyst-hours/month',hint:'Simulator default when omitted: 120 analyst-hours/month.'},
 {key:'seed',label:'Simulation seed',unit:'seed',hint:'Simulator scalar default when omitted: 42. Advanced seed representations remain in JSON.'}
].map(Object.freeze));
function parse(text){
 if(typeof text!=='string')throw Error('Keep the original JSON text draft.');
 const value=JSON.parse(text);
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Research configuration must be a JSON object.');
 const root=objectSpans(text,text.indexOf('{')),configs=root.entries.filter(entry=>entry.key==='config');
 if(configs.length>1)throw Error('Duplicate config is ambiguous; repair Advanced JSON first.');
 if(!configs.length)return {root,config:null,value:{},input:value};
 const config=value.config;
 if(!config||typeof config!=='object'||Array.isArray(config))throw Error('config must be an object; its original value is retained in Advanced JSON.');
 return {root,config:objectSpans(text,configs[0].start),value:config,input:value};
}
function errorFor(key,value){
 if(typeof value!=='number'||!Number.isFinite(value))return 'Enter a finite numeric value.';
 if(key==='capacity')return value<0?'Analyst capacity cannot be negative.':null;
 if(!Number.isSafeInteger(value))return 'This field requires an exactly representable whole number; preserve other representations in Advanced JSON.';
 if(key==='seed')return value<0?'Scalar seed cannot be negative.':null;
 const maximum=key==='cases'?100000:60;
 return value<1||value>maximum?`Enter 1–${maximum} ${key}.`:null;
}
function commonFields(parsed){
 return fields.map(field=>{
   const provided=Object.hasOwn(parsed.value,field.key),value=parsed.value[field.key],duplicate=parsed.config?.entries.filter(entry=>entry.key===field.key).length>1;
   const advancedSeed=field.key==='seed'&&provided&&errorFor(field.key,value)!==null;
   return {...field,provided,value,advancedOnly:advancedSeed,error:duplicate?'Duplicate field is ambiguous; repair Advanced JSON first.':provided&&!advancedSeed?errorFor(field.key,value):null};
  });
}
export function readRareResearchInputFields(text){
 try{
  return {ok:true,fields:commonFields(parse(text))};
 }catch(error){return {ok:false,error:error.message,fields:[]};}
}
export function patchRareResearchConfigField(text,key,draft){
 try{
  if(!fields.some(field=>field.key===key))throw Error('This field is not part of common rare-scenario preparation.');
  const parsed=parse(text),matches=parsed.config?.entries.filter(entry=>entry.key===key)||[];
  if(matches.length>1)throw Error('Duplicate field is ambiguous; repair Advanced JSON first.');
  let value=draft;
  if(typeof draft==='string'){
   if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(draft.trim()))throw Error('Finish a valid numeric draft before committing.');
   value=Number(draft);
  }
  const error=errorFor(key,value);if(error)throw Error(error);
  if(matches.length&&Object.is(parsed.value[key],value))return {ok:true,text,value};
  const encoded=JSON.stringify(value);let next;
  if(matches.length)next=text.slice(0,matches[0].start)+encoded+text.slice(matches[0].end);
  else if(parsed.config)next=text.slice(0,parsed.config.close)+(parsed.config.entries.length?',':'')+JSON.stringify(key)+':'+encoded+text.slice(parsed.config.close);
  else next=text.slice(0,parsed.root.close)+(parsed.root.entries.length?',':'')+'"config":{'+JSON.stringify(key)+':'+encoded+'}'+text.slice(parsed.root.close);
  return {ok:true,text:next,value};
 }catch(error){return {ok:false,text,error:error.message};}
}

export const rareResearchPolicies=Object.freeze(['random','oldest','probability','severity','benefit','benefit_per_hour','greedy','fixed_interval','static_milp','multiperiod_milp','dynamic','fair_milp','robust_milp']);
const assumptions=Object.freeze([
 {key:'dynamics',label:'Evidence dynamics',type:'enum',choices:['linear','jump','diminishing','disease_specific','shocks','mixed'],defaultHint:'mixed'},
 {key:'discovery_rate',label:'Evidence discovery rate',unit:'model rate',min:0,max:1,defaultHint:'0.08'},
 {key:'uncertainty',label:'Estimated evidence uncertainty',unit:'probability scale',min:0,defaultHint:'0.08'},
 {key:'calibration_bias',label:'Estimated evidence calibration bias',unit:'probability scale',defaultHint:'0'},
 {key:'review_log_sigma',label:'Review cost lognormal spread',unit:'log-hours standard deviation',min:0,defaultHint:'0.55'},
 {key:'clinical_weight',label:'Simulated clinical-value exponent',unit:'exponent',defaultHint:'1'},
 {key:'cooldown',label:'Review cooldown',unit:'months',min:1,defaultHint:'3',hint:'Fractional comparison values are retained. Multiperiod solver range construction additionally requires a whole-number cooldown.'},
 {key:'max_reviews',label:'Maximum reviews per case',unit:'review threshold',min:1,defaultHint:'3',hint:'Original comparison semantics are retained; no new whole-number restriction.'},
 {key:'planning_horizon',label:'Multiperiod planning horizon',unit:'months',min:1,defaultHint:'4',hint:'Used by multiperiod planning. Oracle slicing additionally requires a whole-number horizon.'},
 {key:'time_limit',label:'Solver time limit',unit:'seconds',min:0,exclusiveMin:true,defaultHint:'15',hint:'MILP solver budget. Fairness counterfactual uses at least 5 seconds in the existing producer.'},
 {key:'robust_radius',label:'Conditional remaining-opportunity robust radius',min:0,defaultHint:'0',hint:'Used by robust_milp; this is a supplied model uncertainty assumption.'},
 {key:'fairness_min_share',label:'Minimum allocation share per group',unit:'fraction',min:0,max:1/3,defaultHint:'0',hint:'Used by fair_milp; existing upper bound is one third.'},
 {key:'max_allocation_disparity',label:'Maximum allocation disparity',unit:'allocation share difference',type:'nullable',min:0,defaultHint:'null',hint:'Used by fair_milp. Enter null explicitly for no disparity bound.'},
 {key:'fixed_interval',label:'Fixed review interval',unit:'months',min:1,defaultHint:'12',hint:'Additional comparison threshold for fixed_interval policy.'},
 {key:'enforce_urgency',label:'Enforce simulated urgency deadlines',type:'boolean',choices:['true','false'],defaultHint:'false',hint:'MILP policy deadline constraints, not clinical advice.'},
 {key:'forecast_mode',label:'Evidence forecast experiment',type:'enum',choices:['trend','oracle'],defaultHint:'trend',hint:'Oracle uses simulated future estimated evidence; it is not an independently validated forecaster.'},
 {key:'solver_warmstart',label:'Solver warm start',type:'boolean',choices:['true','false'],defaultHint:'true',hint:'Existing MILP incumbent initialization; no solver run occurs here.'}
].map(field=>Object.freeze({type:'number',unit:'model units',...field,choices:field.choices?Object.freeze(field.choices):undefined})));

function assumptionError(field,value){
 if(field.type==='enum')return field.choices.includes(value)?null:'Choose a listed simulation value.';
 if(field.type==='boolean')return typeof value==='boolean'?null:'Choose explicit true or false.';
 if(field.type==='nullable'&&value===null)return null;
 if(typeof value!=='number'||!Number.isFinite(value))return 'Enter a finite numeric value.';
 if(field.min!==undefined&&(field.exclusiveMin?value<=field.min:value<field.min))return `Enter a value ${field.exclusiveMin?'greater than':'at least'} ${field.min}.`;
 if(field.max!==undefined&&value>field.max)return `Enter a value no greater than ${field.max}.`;
 return null;
}
export function readRareResearchPreparationFields(text){
 try{
  const parsed=parse(text),additional=assumptions.map(field=>{
   const provided=Object.hasOwn(parsed.value,field.key),value=parsed.value[field.key];
   const duplicate=parsed.config?.entries.filter(entry=>entry.key===field.key).length>1;
   const representation=provided&&(field.type==='enum'||field.type==='boolean'?!!assumptionError(field,value):value!==null&&typeof value!=='number'||value===null&&field.type!=='nullable');
   return {...field,provided,value,advancedOnly:!!representation,error:duplicate?'Duplicate field is ambiguous; repair Advanced JSON first.':provided&&!representation?assumptionError(field,value):null,hint:`Producer default when omitted: ${field.defaultHint}. ${field.hint||''}`};
  });
  const provided=Object.hasOwn(parsed.input,'policy'),value=parsed.input.policy,duplicate=parsed.root.entries.filter(entry=>entry.key==='policy').length>1;
  return {ok:true,fields:[...commonFields(parsed).map(field=>({...field,common:true,type:'number'})),...additional],policy:{key:'$policy',type:'enum',label:'Simulation decision policy',provided,value,choices:rareResearchPolicies,advancedOnly:provided&&!rareResearchPolicies.includes(value),error:duplicate?'Duplicate policy is ambiguous; repair Advanced JSON first.':null,hint:'Producer default when omitted: greedy. These are simulation decision rules, not clinically validated recommendations.'}};
 }catch(error){return {ok:false,error:error.message,fields:[]};}
}
export function patchRareResearchPreparationField(text,key,draft){
 if(fields.some(field=>field.key===key))return patchRareResearchConfigField(text,key,draft);
 try{
  const field=key==='$policy'?{type:'enum',choices:rareResearchPolicies}:assumptions.find(field=>field.key===key);
  if(!field)throw Error('Unknown rare preparation field.');
  const parsed=parse(text),root=key==='$policy',name=root?'policy':key,span=root?parsed.root:parsed.config,container=root?parsed.input:parsed.value;
  const matches=span?.entries.filter(entry=>entry.key===name)||[];
  if(matches.length>1)throw Error('Duplicate field is ambiguous; repair Advanced JSON first.');
  let value=draft;
  if(field.type==='boolean'){
   if(draft==='true')value=true;else if(draft==='false')value=false;
  }else if(field.type!=='enum'){
   if(field.type==='nullable'&&(draft===null||draft==='null'))value=null;
   else if(typeof draft==='string'){
    if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(draft.trim()))throw Error('Finish a valid numeric draft before committing.');
    value=Number(draft);
   }
  }
  const error=assumptionError(field,value);if(error)throw Error(error);
  if(matches.length&&Object.is(container[name],value))return {ok:true,text,value};
  const encoded=JSON.stringify(value);let next;
  if(matches.length)next=text.slice(0,matches[0].start)+encoded+text.slice(matches[0].end);
  else if(span)next=text.slice(0,span.close)+(span.entries.length?',':'')+JSON.stringify(name)+':'+encoded+text.slice(span.close);
  else next=text.slice(0,parsed.root.close)+(parsed.root.entries.length?',':'')+'"config":{'+JSON.stringify(name)+':'+encoded+'}'+text.slice(parsed.root.close);
  return {ok:true,text:next,value};
 }catch(error){return {ok:false,text,error:error.message};}
}
