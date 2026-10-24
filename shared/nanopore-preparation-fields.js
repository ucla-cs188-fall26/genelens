import {jsonObjectSourceSpans,jsonArraySourceSpans} from './json-object-source-spans.js';
import {parseIntervalSelection} from './selection-input.js';
export const nanoporePolicies=Object.freeze(['sequence_all','random','target_intervals','breakpoint','coverage','sitewise','sv_information']);
export const nanoporeHypothesisKinds=Object.freeze(['reference','deletion','insertion','inversion','duplication','translocation']);
const definitions=[
 ['genome_size','Synthetic chromosome length','model bases','positive-integer',200000],['pores','Pores','count','positive-integer',4],
 ['duration','Simulation duration','seconds','positive',240],['speed','Sequencing speed','bases/second','positive',450],['prefix','Observed prefix','model bases','positive',800],
 ['read_median','Read length median','model bases','positive',12000],['read_sigma','Read length log spread','dimensionless','positive',0.6],
 ['error','Observation error','fraction','error',0.08],['mapping_delay','Mapping delay','seconds','nonnegative',0.05],['decision_delay','Decision delay','seconds','nonnegative',0.002],
 ['recovery','Pore recovery delay','seconds','nonnegative',0.4],['threshold','Posterior decision threshold','model fraction','threshold',0.95],
 ['utility_threshold','Information utility threshold','model bits/second','nonnegative',0.001],['accept_probability','Random-policy acceptance probability','fraction','probability',0.3],
 ['mapping_sd','Mapping noise spread','model bases','nonnegative',100],['seed','Simulation seed','seed','seed',42]
].map(([key,label,unit,rule,defaultHint])=>Object.freeze({key,label,unit,rule,defaultHint}));
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const has=(value,key)=>Object.hasOwn(value,key);
export function nanoporeDeclaredLength(model){
 if(!model?.ok)return null;
 const field=model.fields?.find(field=>field.key==='genome_size');
 const value=field?.provided?field.value:200000;
 return Number.isSafeInteger(value)&&value>0?value:null;
}
function rawDeclaredLength(root){
 if(has(root,'config')&&!object(root.config))return null;
 const value=has(root.config||{},'genome_size')?root.config.genome_size:200000;
 return Number.isSafeInteger(value)&&value>0?value:null;
}
function parse(text){
 if(typeof text!=='string')throw Error('Keep the original JSON text draft.');
 const value=JSON.parse(text);if(!object(value))throw Error('Original simulation input must be an object.');
 const spans=jsonObjectSourceSpans(text,text.indexOf('{'));
 const entry=key=>{const matches=spans.entries.filter(entry=>entry.key===key);if(matches.length>1)throw Error(`Duplicate ${key} is ambiguous; repair Advanced JSON first.`);return matches[0];};
 return {value,spans,entry};
}
function numeric(draft){
 if(typeof draft==='string'){
  if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(draft.trim()))throw Error('Finish a valid numeric draft before committing.');
  draft=Number(draft);
 }
 if(typeof draft!=='number'||!Number.isFinite(draft))throw Error('Enter a finite numeric value.');
 return draft;
}
function validateConfig(field,value){
 const rule=field.rule;
 if(rule==='seed'&&(!Number.isSafeInteger(value)||value<0))throw Error('Use a nonnegative exactly representable scalar seed, or preserve advanced seed in JSON.');
 if(rule==='positive-integer'&&(!Number.isSafeInteger(value)||value<=0))throw Error('Enter a positive exactly representable whole-number dimension.');
 if(rule==='positive'&&value<=0)throw Error('Enter a positive value.');
 if(rule==='nonnegative'&&value<0)throw Error('Enter a nonnegative value.');
 if(rule==='error'&&(value<0||value>=1))throw Error('Observation error must be at least zero and below one.');
 if(rule==='threshold'&&(value<=0||value>=1))throw Error('Posterior threshold must be strictly between zero and one.');
 if(rule==='probability'&&(value<0||value>1))throw Error('Acceptance probability must be between zero and one.');
}
function patchMember(text,spans,key,value){
 const matches=spans.entries.filter(entry=>entry.key===key);if(matches.length>1)throw Error('Duplicate active field is ambiguous; repair Advanced JSON first.');
 const encoded=JSON.stringify(value);if(encoded===undefined)throw Error('Preparation value must be JSON data.');
 return matches.length?text.slice(0,matches[0].start)+encoded+text.slice(matches[0].end):text.slice(0,spans.close)+(spans.entries.length?',':'')+JSON.stringify(key)+':'+encoded+text.slice(spans.close);
}
function hypothesisArray(text,parsed){
 const entry=parsed.entry('hypotheses');if(!entry||!Array.isArray(parsed.value.hypotheses))throw Error('An explicit hypothesis array is required; original input retained.');
 return {entry,rows:parsed.value.hypotheses,spans:jsonArraySourceSpans(text,entry.start)};
}
function attempt(text,run){try{return run();}catch(error){return {ok:false,text,error:error.message};}}
export function readNanoporePreparation(text){
 try{
  const parsed=parse(text),root=parsed.value,configEntry=parsed.entry('config');
  if(configEntry&&!object(root.config))throw Error('Explicit config must be an object; original value remains in Advanced JSON.');
  const config=root.config||{},providedHypotheses=has(root,'hypotheses'),rows=providedHypotheses&&Array.isArray(root.hypotheses)?root.hypotheses:null;
  const providedTruth=has(root,'truth'),value=root.truth,scalar=providedTruth&&Number.isSafeInteger(value)&&value>=0,effectiveIndex=providedTruth?(scalar?value:null):1;
  const count=rows?.length??null,knownCount=providedHypotheses?count:2;
  return {ok:true,fields:definitions.map(field=>({ ...field,provided:has(config,field.key),value:config[field.key],advancedOnly:field.rule==='seed'&&has(config,field.key)&&(!Number.isSafeInteger(config[field.key])||config[field.key]<0) })),
   policy:{provided:has(root,'policy'),value:root.policy,defaultHint:'sv_information',choices:nanoporePolicies},
   hypotheses:{provided:providedHypotheses,status:providedHypotheses?(rows?'supplied':'unavailable'):'omitted',rows,count},
   truth:{provided:providedTruth,value,effectiveIndex,representation:providedTruth&&!scalar?'advanced':'scalar',error:effectiveIndex!==null&&knownCount!==null&&effectiveIndex>=knownCount?'The declared/default truth index has no original hypothesis row.':null},
   limitations:['Synthetic-coordinate model, not the opened DNA or a measured chromosome.','Model defaults remain omitted; preview does not create hypotheses.','Declared confidence and evidence-type metadata are not used by current web inference.','Ordinary coordinate controls may leave advanced coordinates in JSON without rejecting original Run.']};
 }catch(error){return {ok:false,error:error.message,fields:[],hypotheses:{provided:false,status:'unavailable',rows:null,count:null}};}
}
export function patchNanoporeConfigField(text,key,draft){return attempt(text,()=>{
 const field=definitions.find(field=>field.key===key);if(!field)throw Error('Unknown simulation configuration field.');
 const parsed=parse(text),entry=parsed.entry('config');if(entry&&!object(parsed.value.config))throw Error('Explicit config must remain an object.');
 const value=numeric(draft);validateConfig(field,value);
 if(entry&&Object.is(parsed.value.config[key],value))return {ok:true,text,value};
 const next=entry?patchMember(text,jsonObjectSourceSpans(text,entry.start),key,value):patchMember(text,parsed.spans,'config',{[key]:value});
 return {ok:true,text:next,value};
});}
export function patchNanoporePolicy(text,value){return attempt(text,()=>{
 if(!nanoporePolicies.includes(value))throw Error('Choose an existing sampling policy.');
 const parsed=parse(text);parsed.entry('policy');return {ok:true,text:has(parsed.value,'policy')&&parsed.value.policy===value?text:patchMember(text,parsed.spans,'policy',value),value};
});}
export function patchNanoporeTruth(text,draft){return attempt(text,()=>{
 const parsed=parse(text),value=numeric(draft),count=has(parsed.value,'hypotheses')?(Array.isArray(parsed.value.hypotheses)?parsed.value.hypotheses.length:0):2;
 if(!Number.isSafeInteger(value)||value<0||value>=count)throw Error('Choose an existing original hypothesis index.');
 parsed.entry('truth');return {ok:true,text:has(parsed.value,'truth')&&Object.is(parsed.value.truth,value)?text:patchMember(text,parsed.spans,'truth',value),value};
});}
export function patchNanoporeHypothesisField(text,index,key,draft){return attempt(text,()=>{
 const parsed=parse(text),array=hypothesisArray(text,parsed),row=array.rows[index],entry=array.spans.entries[index];
 if(!Number.isSafeInteger(index)||index<0||!entry||!object(row))throw Error('Original hypothesis row is unavailable.');
 let value=draft;
 if(key==='kind'){if(!nanoporeHypothesisKinds.includes(value))throw Error('Choose an existing structural-variant kind.');}
 else if(['start','end','prior','allele_fraction','confidence','uncertainty'].includes(key)){
  value=numeric(draft);
  if(key==='prior'&&value<=0)throw Error('Prior must be positive.');
  if(key==='allele_fraction'&&(value<0||value>1))throw Error('Allele fraction must be between zero and one.');
  if(key==='start'&&(typeof row.end!=='number'||value>row.end)||key==='end'&&(typeof row.start!=='number'||value<row.start))throw Error('Hypothesis end must not precede start; original coordinates retained.');
 }else if(key==='evidence_types'){
  if(typeof value==='string')value=JSON.parse(value);
  if(!Array.isArray(value)||value.some(item=>typeof item!=='string'))throw Error('Use a string array for structured declared metadata; preserve other forms in Advanced JSON.');
 }else throw Error('Unknown declared hypothesis field.');
 const unchanged=Object.is(row[key],value)||key==='evidence_types'&&JSON.stringify(row[key])===JSON.stringify(value);
 return {ok:true,text:unchanged?text:patchMember(text,jsonObjectSourceSpans(text,entry.start),key,value),value};
});}
export function nanoporeHumanTarget(row,length){
 if(!object(row)||!Number.isSafeInteger(length)||length<1||!Number.isSafeInteger(row.start)||!Number.isSafeInteger(row.end)||row.start<0||row.end<row.start||row.end>length)return null;
 return row.start===row.end?`boundary:${row.start}`:`${row.start+1}-${row.end}`;
}
function targetFromText(text,length){
 if(typeof text!=='string'||!Number.isSafeInteger(length)||length<1)throw Error('Ordinary targets require a declared whole-number synthetic chromosome length. Advanced coordinates remain unchanged.');
 const boundary=/^\s*boundary:\s*(\d+)\s*$/i.exec(text);
 if(boundary){const value=Number(boundary[1]);if(!Number.isSafeInteger(value)||value<0||value>length)throw Error('Choose a boundary within the declared synthetic chromosome.');return {start:value,end:value};}
 let targets;try{targets=parseIntervalSelection(text,length);}catch{throw Error(`Use one 1-based inclusive interval within synthetic bases 1–${length}, or boundary:0–${length}.`);}
 if(targets.length!==1)throw Error('Choose one interval or one explicit boundary for this hypothesis.');
 return targets[0];
}
export function patchNanoporeHypothesisTarget(text,index,targetText){return attempt(text,()=>{
 const parsed=parse(text),array=hypothesisArray(text,parsed),length=rawDeclaredLength(parsed.value);
 if(!Number.isSafeInteger(index)||index<0||!array.spans.entries[index]||nanoporeHumanTarget(array.rows[index],length)===null)throw Error('This original coordinate representation remains in Advanced JSON; other supported fields may still be edited.');
 const target=targetFromText(targetText,length),entry=array.spans.entries[index];
 if(array.rows[index].start===target.start&&array.rows[index].end===target.end)return {ok:true,text,value:target};
 let next=patchMember(text,jsonObjectSourceSpans(text,entry.start),'start',target.start);
 const updated=parse(next),updatedArray=hypothesisArray(next,updated);next=patchMember(next,jsonObjectSourceSpans(next,updatedArray.spans.entries[index].start),'end',target.end);
 return {ok:true,text:next,value:target};
});}
export function buildNanoporeHypothesis(values,length){
 if(!object(values)||!nanoporeHypothesisKinds.includes(values.kind))throw Error('Choose an explicit structural-variant kind.');
 const row={kind:values.kind,...targetFromText(values.target,length)};
 for(const key of ['prior','allele_fraction','confidence','uncertainty']){
  if(values[key]===undefined||typeof values[key]==='string'&&!values[key].trim())continue;
  const value=numeric(values[key]);if(key==='prior'&&value<=0)throw Error('Prior must be positive.');if(key==='allele_fraction'&&(value<0||value>1))throw Error('Allele fraction must be between zero and one.');row[key]=value;
 }
 if(values.evidence_types!==undefined&&String(values.evidence_types).trim()){
  const value=JSON.parse(values.evidence_types);if(!Array.isArray(value)||value.some(item=>typeof item!=='string'))throw Error('Declared evidence metadata must be a string array in this form.');row.evidence_types=value;
 }
 return row;
}
export function appendNanoporeHypothesis(text,row,{explicitTruth}={}){return attempt(text,()=>{
 if(!object(row)||!nanoporeHypothesisKinds.includes(row.kind)||typeof row.start!=='number'||!Number.isFinite(row.start)||typeof row.end!=='number'||!Number.isFinite(row.end)||row.end<row.start)throw Error('Choose an explicit kind/start/end for the new hypothesis.');
 if(has(row,'prior')&&numeric(row.prior)<=0)throw Error('Prior must be positive.');
 if(has(row,'allele_fraction')&&(numeric(row.allele_fraction)<0||row.allele_fraction>1))throw Error('Allele fraction must be between zero and one.');
 const parsed=parse(text),entry=parsed.entry('hypotheses');let next,count=0;
 if(entry){const array=hypothesisArray(text,parsed);count=array.rows.length;next=text.slice(0,array.spans.close)+(count?',':'')+JSON.stringify(row)+text.slice(array.spans.close);}
 else next=patchMember(text,parsed.spans,'hypotheses',[row]);
 const truth=has(parsed.value,'truth')?parsed.value.truth:1,originalChoice=!!entry&&Number.isSafeInteger(truth)&&truth>=0&&truth<count;
 if(!originalChoice){
  if(!Number.isSafeInteger(explicitTruth)||explicitTruth<0||explicitTruth>count)throw Error('Choose evaluator truth explicitly for this new or previously unbound hypothesis set; no default model is substituted.');
  const selected=patchNanoporeTruth(next,explicitTruth);if(!selected.ok)throw Error(selected.error);next=selected.text;
 }
 return {ok:true,text:next,value:row};
});}
export function prepareNanoporeDeletion(text,index){return attempt(text,()=>{
 const parsed=parse(text),array=hypothesisArray(text,parsed),truthEntry=parsed.entry('truth'),truth=parsed.value.truth;
 if(!Number.isSafeInteger(index)||index<0||index>=array.rows.length)throw Error('Original hypothesis row is unavailable.');
 if(!truthEntry||!Number.isSafeInteger(truth)||truth<0||truth>=array.rows.length)throw Error('Choose an explicit scalar evaluator truth before reviewing deletion; no neighbor/default is substituted.');
 if(index===truth)throw Error('Choose another evaluator truth explicitly before deleting its selected original row.');
 const entries=array.spans.entries,current=entries[index],start=entries.length===1?current.start:index===entries.length-1?entries[index-1].end:current.start,end=index<entries.length-1?entries[index+1].start:current.end;
 let next=text.slice(0,start)+text.slice(end);const truthAfter=index<truth?truth-1:truth;
 if(truthAfter!==truth){const patched=patchNanoporeTruth(next,truthAfter);if(!patched.ok)throw Error(patched.error);next=patched.text;}
 return {ok:true,text:next,review:{originalInput:text,deletedOriginalIndex:index,truthBefore:truth,truthAfter,message:`Delete original row ${index+1}; evaluator truth retains original row ${truth+1}, index ${truth} → ${truthAfter}.`}};
});}
export function patchNanoporePreparationField(text,key,draft){
 if(key==='$policy')return patchNanoporePolicy(text,draft);
 if(key==='$truth')return patchNanoporeTruth(text,draft);
 const hypothesis=/^\$hyp:(\d+):(kind|start|end|prior|allele_fraction|confidence|uncertainty|evidence_types)$/.exec(key);
 if(hypothesis)return patchNanoporeHypothesisField(text,Number(hypothesis[1]),hypothesis[2],draft);
 const target=/^\$target:(\d+)$/.exec(key);if(target)return patchNanoporeHypothesisTarget(text,Number(target[1]),draft);
 if(key==='$delete')return attempt(text,()=>prepareNanoporeDeletion(text,numeric(draft)));
 if(key==='$append')return attempt(text,()=>{const parsed=parse(text),values=JSON.parse(draft),row=buildNanoporeHypothesis(values,rawDeclaredLength(parsed.value));return appendNanoporeHypothesis(text,row,{explicitTruth:values.explicitTruth===undefined||values.explicitTruth===''?undefined:numeric(values.explicitTruth)});});
 return patchNanoporeConfigField(text,key,draft);
}
