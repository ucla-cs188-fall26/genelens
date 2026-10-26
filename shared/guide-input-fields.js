import {readLosslessJSONObject} from './lossless-json-object.js';
const guideKinds=['crispr','minimal-guides','multiplex-crispr','population-crispr'];
const definitions=[
 ['maxGuides','Maximum guide count','count','Existing solver default: 96.'],
 ['spacing','Minimum same-contig guide spacing','bp','Existing solver default: 100 bp.'],
 ['gcMin','Minimum guide GC fraction','fraction 0–1','Existing filter default: 0.4.'],
 ['gcMax','Maximum guide GC fraction','fraction 0–1','Existing filter default: 0.6.'],
 ['maxOffTarget','Maximum supplied off-target score','score','Existing filter default: 0.3. A local score is not genome-wide specificity.'],
 ['requireGenomeWideUnique','Require demonstrated genome-wide uniqueness','boolean','Only explicit true requires genomeWideUnique:true on supplied candidates.'],
 ['lambda','Off-target penalty weight','weight','Existing scoring default: 1.'],
 ['gamma','Per-guide penalty','weight','Existing scoring default: 0.1.'],
 ['populationCoverage','Required weighted cohort coverage','fraction greater than 0 through 1','Existing cohort default: 0.99.'],
 ['minEfficiency','Minimum supplied efficiency','score','Existing cohort filter default: 0.5.']
].map(([key,label,unit,defaultHint])=>Object.freeze({key,label,unit,defaultHint}));
const fieldsFor=kind=>guideKinds.includes(kind)?definitions.filter(field=>!['lambda','gamma'].includes(field.key)||['crispr','multiplex-crispr'].includes(kind)).filter(field=>!['populationCoverage','minEfficiency'].includes(field.key)||kind==='population-crispr'):null;
function errorFor(key,value){
 if(key==='requireGenomeWideUnique')return typeof value==='boolean'?null:'Choose an explicit boolean value.';
 if(typeof value!=='number'||!Number.isFinite(value))return 'Enter a finite numeric value.';
 if(['maxGuides','spacing'].includes(key)&&(!Number.isSafeInteger(value)||value<0))return 'Enter a nonnegative safe whole number.';
 if(['gcMin','gcMax'].includes(key)&&(value<0||value>1))return 'GC is a fraction from 0 to 1, not a percent.';
 if(key==='populationCoverage'&&(value<=0||value>1))return 'Cohort coverage must be greater than zero and at most one.';
 return null;
}
export function readGuideInputFields(text,kind){
 try{const definitions=fieldsFor(kind);if(!definitions)throw Error('Structured guide fields are unavailable for this mode.');const {model,entries}=readLosslessJSONObject(text);
 return {ok:true,fields:definitions.map(field=>{const provided=Object.hasOwn(model,field.key),value=model[field.key];return {...field,provided,value,error:entries.filter(entry=>entry.key===field.key).length>1?'Duplicate field is ambiguous; repair Advanced JSON first.':provided&&value!==null?errorFor(field.key,value):null};})};
 }catch(error){return {ok:false,error:error.message,fields:[]};}
}
/** Replace only deliberate scalar spans. All other original bytes are retained. */
export function patchGuideInputFields(text,kind,changes){
 const original=text;
 try{const definitions=fieldsFor(kind);if(!definitions)throw Error('Choose a registered guide mode.');
 for(const [key,draft]of Object.entries(changes)){
  if(!definitions.some(field=>field.key===key))throw Error('This field is not editable in the selected guide mode.');
  const parsed=readLosslessJSONObject(text),matches=parsed.entries.filter(entry=>entry.key===key);if(matches.length>1)throw Error('Duplicate field is ambiguous; repair Advanced JSON first.');
  let value=draft;if(key!=='requireGenomeWideUnique'&&typeof draft==='string'){const raw=draft.trim();if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw))throw Error('Finish a valid numeric draft before updating inputs.');value=Number(raw);}
  const error=errorFor(key,value);if(error)throw Error(error);if(matches.length&&Object.is(parsed.model[key],value))continue;
  const serialized=JSON.stringify(value);text=matches.length?text.slice(0,matches[0].start)+serialized+text.slice(matches[0].end):text.slice(0,parsed.close)+(parsed.entries.length?',':'')+JSON.stringify(key)+':'+serialized+text.slice(parsed.close);
 }
 const {model,entries}=readLosslessJSONObject(text);if(Object.hasOwn(changes,'gcMin')||Object.hasOwn(changes,'gcMax')){if(['gcMin','gcMax'].some(key=>entries.filter(entry=>entry.key===key).length>1))throw Error('Duplicate GC bound is ambiguous; repair Advanced JSON first.');if(typeof model.gcMin==='number'&&typeof model.gcMax==='number'&&model.gcMin>model.gcMax)throw Error('Minimum GC must not exceed maximum GC.');}
 return {ok:true,text};
 }catch(error){return {ok:false,text:original,error:error.message};}
}
