const definitions=[
  ['length','Primer length','bp','preparation','Generation default: 20 bp.'],
  ['step','Candidate search step','bp','preparation','Generation default: 5 bp.'],
  ['ampliconMin','Minimum amplicon length','bp','preparation-and-solver','Generation default: 70 bp; supplied-candidate filter absent when omitted.'],
  ['ampliconMax','Maximum amplicon length','bp','preparation-and-solver','Generation default: 180 bp; supplied-candidate filter absent when omitted.'],
  ['tmMin','Minimum Wallace melting estimate','°C','preparation-and-solver','Existing default: 50 °C.'],
  ['tmMax','Maximum Wallace melting estimate','°C','preparation-and-solver','Existing default: 70 °C.'],
  ['gcMin','Minimum GC fraction','fraction 0–1','preparation-and-solver','Existing default: 0.35.'],
  ['gcMax','Maximum GC fraction','fraction 0–1','preparation-and-solver','Existing default: 0.65.'],
  ['tmTolerance','Melting estimate tolerance','°C','preparation-and-solver','Pair default: 4 °C; multiplex shared-pool default: 3 °C.'],
  ['pools','Reaction pools','count','solver','Existing multiplex default: 1 pool.'],
  ['requireAll','Require every requested target','boolean','solver','No all-target constraint unless enabled.']
].map(([key,label,unit,usage,defaultHint])=>Object.freeze({key,label,unit,usage,defaultHint}));
const fieldsFor=kind=>['primer','multiplex-pcr'].includes(kind)?definitions.filter(field=>kind==='multiplex-pcr'||!['pools','requireAll'].includes(field.key)):null;
const space=char=>char===' '||char==='\t'||char==='\n'||char==='\r';
function stringEnd(text,start){
  let index=start+1;
  while(index<text.length){if(text[index]==='\\'){index+=2;continue;}if(text[index++]==='"')return index;}
  throw Error('JSON string is incomplete.');
}
function parsedModel(text){
  if(typeof text!=='string')throw Error('Input model must remain a JSON text draft.');
  const model=JSON.parse(text);
  if(!model||typeof model!=='object'||Array.isArray(model))throw Error('Advanced input must be a JSON object.');
  let index=text.indexOf('{')+1;const entries=[];
  while(index<text.length){
    while(space(text[index]))index++;
    if(text[index]==='}')return {model,entries,close:index};
    const keyStart=index,keyEnd=stringEnd(text,index),key=JSON.parse(text.slice(keyStart,keyEnd));
    index=keyEnd;while(space(text[index]))index++;index++;while(space(text[index]))index++;
    const start=index;let depth=0;
    while(index<text.length){
      const char=text[index];
      if(char==='"'){index=stringEnd(text,index);continue;}
      if(char==='['||char==='{')depth++;
      else if(char===']'||char==='}'){if(depth===0)break;depth--;}
      else if(char===','&&depth===0)break;
      index++;
    }
    let end=index;while(end>start&&space(text[end-1]))end--;
    entries.push({key,start,end});
    if(text[index]==='}')return {model,entries,close:index};
    index++;
  }
  throw Error('Input object is incomplete.');
}
function errorFor(key,value){
  if(key==='requireAll')return typeof value==='boolean'?null:'Choose an explicit boolean value.';
  if(typeof value!=='number'||!Number.isFinite(value))return 'Enter a finite numeric value.';
  if(['length','step','ampliconMin','ampliconMax','pools'].includes(key)&&!Number.isSafeInteger(value))return 'Enter a safe whole-number value in the declared units.';
  if(key==='length'&&(value<12||value>35))return 'Primer length must be 12–35 bp.';
  if(key==='step'&&value<=0)return 'Candidate search step must be positive.';
  if(['ampliconMin','ampliconMax'].includes(key)&&value<0)return 'Amplicon length cannot be negative.';
  if(['gcMin','gcMax'].includes(key)&&(value<0||value>1))return 'GC is a fraction from 0 to 1, not a percent.';
  if(key==='pools'&&(value<1||value>12))return 'Reaction pools must be 1–12.';
  return null;
}
export function readPrimerInputFields(text,kind='primer'){
  try{
    const definitions=fieldsFor(kind);if(!definitions)throw Error('Structured primer fields are unavailable for this tool.');
    const parsed=parsedModel(text);
    return {ok:true,fields:definitions.map(field=>{
      const provided=Object.hasOwn(parsed.model,field.key),value=parsed.model[field.key];
      const error=parsed.entries.filter(entry=>entry.key===field.key).length>1?'Duplicate field is ambiguous; repair Advanced JSON first.':provided&&value!==null?errorFor(field.key,value):null;
      return {...field,provided,value,error};
    })};
  }catch(error){return {ok:false,error:error.message,fields:[]};}
}
export function patchPrimerInputField(text,kind,key,draft){
  try{
    const definition=fieldsFor(kind)?.find(field=>field.key===key);if(!definition)throw Error('This field is not editable in the selected primer mode.');
    const parsed=parsedModel(text),matches=parsed.entries.filter(entry=>entry.key===key);
    if(matches.length>1)throw Error('Duplicate field is ambiguous; repair Advanced JSON first.');
    let value=draft;
    if(key!=='requireAll'){
      if(typeof draft==='string'){
        const raw=draft.trim();if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw))throw Error('Finish a valid numeric draft before committing.');
        value=Number(raw);
      }
    }
    const error=errorFor(key,value);if(error)throw Error(error);
    const pairs={ampliconMin:'ampliconMax',ampliconMax:'ampliconMin',tmMin:'tmMax',tmMax:'tmMin',gcMin:'gcMax',gcMax:'gcMin'},peer=pairs[key];
    if(peer&&typeof parsed.model[peer]==='number'&&(key.endsWith('Min')?value>parsed.model[peer]:value<parsed.model[peer]))throw Error('Minimum must not exceed maximum.');
    if(matches.length&&Object.is(parsed.model[key],value))return {ok:true,text,value};
    const serialized=JSON.stringify(value);
    const next=matches.length?text.slice(0,matches[0].start)+serialized+text.slice(matches[0].end):text.slice(0,parsed.close)+(parsed.entries.length?',':'')+JSON.stringify(key)+':'+serialized+text.slice(parsed.close);
    return {ok:true,text:next,value};
  }catch(error){return {ok:false,text,error:error.message};}
}

/** Only the existing primer binding may replace these derived context values.
 * This does not change ownership eligibility or accept arbitrary field names. */
export function patchPrimerDerivedContext(text,changes){
  for(const [key,value]of Object.entries(changes)){
    if(!['sequence','targets','candidates'].includes(key))throw Error('Unsupported derived primer context field.');
    const parsed=parsedModel(text),matches=parsed.entries.filter(entry=>entry.key===key);
    if(matches.length>1)throw Error('Duplicate derived primer field is ambiguous; repair Advanced JSON first.');
    const serialized=JSON.stringify(value);
    if(serialized===undefined)throw Error('Derived primer context must be JSON data.');
    text=matches.length?text.slice(0,matches[0].start)+serialized+text.slice(matches[0].end):text.slice(0,parsed.close)+(parsed.entries.length?',':'')+JSON.stringify(key)+':'+serialized+text.slice(parsed.close);
  }
  return text;
}
