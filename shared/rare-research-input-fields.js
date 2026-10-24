const fields=Object.freeze([
 {key:'cases',label:'Simulated cases',unit:'cases',hint:'Simulator default when omitted: 1000.'},
 {key:'months',label:'Simulation duration',unit:'months',hint:'Simulator default when omitted: 12 months.'},
 {key:'capacity',label:'Analyst capacity per month',unit:'analyst-hours/month',hint:'Simulator default when omitted: 120 analyst-hours/month.'},
 {key:'seed',label:'Simulation seed',unit:'seed',hint:'Simulator scalar default when omitted: 42. Advanced seed representations remain in JSON.'}
].map(Object.freeze));
const whitespace=char=>char===' '||char==='\t'||char==='\r'||char==='\n';
function stringEnd(text,start){
 let index=start+1;
 while(index<text.length){if(text[index]==='\\'){index+=2;continue;}if(text[index++]==='"')return index;}
 throw Error('JSON string is incomplete.');
}
// JSON.parse validates syntax; this scanner only locates spans in that original
// source. Parsed unknown values are never reserialized or normalized.
function objectSpans(text,open){
 let index=open+1;const entries=[];
 while(index<text.length){
  while(whitespace(text[index]))index++;
  if(text[index]==='}')return {entries,close:index};
  const end=stringEnd(text,index),key=JSON.parse(text.slice(index,end));index=end;
  while(whitespace(text[index]))index++;
  index++;while(whitespace(text[index]))index++;
  const start=index;let depth=0;
  while(index<text.length){
   const char=text[index];
   if(char==='"'){index=stringEnd(text,index);continue;}
   if(char==='{'||char==='[')depth++;
   else if(char==='}'||char===']'){if(depth===0)break;depth--;}
   else if(char===','&&depth===0)break;
   index++;
  }
  let stop=index;while(stop>start&&whitespace(text[stop-1]))stop--;
  entries.push({key,start,end:stop});
  if(text[index]==='}')return {entries,close:index};
  index++;
 }
 throw Error('JSON object is incomplete.');
}
function parse(text){
 if(typeof text!=='string')throw Error('Keep the original JSON text draft.');
 const value=JSON.parse(text);
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Research configuration must be a JSON object.');
 const root=objectSpans(text,text.indexOf('{')),configs=root.entries.filter(entry=>entry.key==='config');
 if(configs.length>1)throw Error('Duplicate config is ambiguous; repair Advanced JSON first.');
 if(!configs.length)return {root,config:null,value:{}};
 const config=value.config;
 if(!config||typeof config!=='object'||Array.isArray(config))throw Error('config must be an object; its original value is retained in Advanced JSON.');
 return {root,config:objectSpans(text,configs[0].start),value:config};
}
function errorFor(key,value){
 if(typeof value!=='number'||!Number.isFinite(value))return 'Enter a finite numeric value.';
 if(key==='capacity')return value<0?'Analyst capacity cannot be negative.':null;
 if(!Number.isSafeInteger(value))return 'This field requires an exactly representable whole number; preserve other representations in Advanced JSON.';
 if(key==='seed')return value<0?'Scalar seed cannot be negative.':null;
 const maximum=key==='cases'?100000:60;
 return value<1||value>maximum?`Enter 1–${maximum} ${key}.`:null;
}
export function readRareResearchInputFields(text){
 try{
  const parsed=parse(text);
  return {ok:true,fields:fields.map(field=>{
   const provided=Object.hasOwn(parsed.value,field.key),value=parsed.value[field.key],duplicate=parsed.config?.entries.filter(entry=>entry.key===field.key).length>1;
   const advancedSeed=field.key==='seed'&&provided&&errorFor(field.key,value)!==null;
   return {...field,provided,value,advancedOnly:advancedSeed,error:duplicate?'Duplicate field is ambiguous; repair Advanced JSON first.':provided&&!advancedSeed?errorFor(field.key,value):null};
  })};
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
