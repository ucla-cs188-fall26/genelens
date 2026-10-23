import {dna} from './model.js';

export function trainingPairIssues(pair){
  if(!pair||typeof pair!=='object')return ['Pair record is not an object.'];
  const issues=[];
  if(typeof pair.function!=='string'||!pair.function.trim()||pair.function.length>2000)issues.push('Function description must be nonempty and at most 2,000 characters.');
  try{dna(pair.dna);}catch(error){issues.push(error.message);}
  return issues;
}

/** Shape review only. Original JSON text and parsed row references are retained;
 * this neither authorizes execution nor validates biological evidence. */
export function inspectTrainingInput(raw){
  const failed=reason=>({raw,valid:false,reason,config:null,checkedRows:0,issues:[reason],lists:{}});
  let config;
  try{config=JSON.parse(raw);}catch{return failed('Finish valid JSON before reviewing the dataset.');}
  if(!config||typeof config!=='object'||Array.isArray(config))return failed('Training configuration must be a JSON object.');
  const issues=[],lists={};let checkedRows=0,invalidRows=0;
  for(const key of ['pairs','validationPairs']){
    const supplied=Object.hasOwn(config,key),value=config[key];
    const state=Array.isArray(value)?'array':!supplied?'omitted':key==='validationPairs'&&!value?'server-empty-falsy':'malformed';
    const rows=Array.isArray(value)?value:[];
    lists[key]={state,count:state==='malformed'?null:rows.length,rows};
    if(key==='pairs'&&(!Array.isArray(value)||rows.length<2||rows.length>1000))issues.push('Provide 2–1,000 function/DNA training pairs.');
    if(key==='validationPairs'&&state==='malformed')issues.push('Validation pairs are not an inspectable pair array.');
    for(const row of rows){checkedRows++;if(trainingPairIssues(row).length)invalidRows++;}
  }
  if(invalidRows)issues.push(`${invalidRows} supplied rows fail function/DNA shape checks.`);
  for(const [key,min,max]of [['steps',1,500],['maxTokens',32,2048],['learningRate',.000001,.01]]){
    if(config[key]!==undefined&&(!Number.isFinite(config[key])||config[key]<min||config[key]>max))issues.push(`Invalid ${key} (${min}–${max}).`);
  }
  if(config.steps!==undefined&&!Number.isInteger(config.steps))issues.push('Steps must be an integer.');
  return {raw,config,lists,checkedRows,invalidRows,issues,valid:issues.length===0,reason:issues.length?'Shape review found issues.':'Supplied JSON shape checks passed; server validation and execution remain separate.'};
}

export function trainingPreviewPage(model,list,page=0){
  const source=model?.lists?.[list];
  if(!source)return {page:0,pageCount:0,count:null,rows:[]};
  const size=25,count=source.count,pageCount=Math.ceil((count??0)/size);
  const current=Math.min(Math.max(Number.isSafeInteger(page)?page:0,0),Math.max(0,pageCount-1));
  return {page:current,pageCount,count,rows:source.rows.slice(current*size,(current+1)*size).map((original,index)=>({ordinal:current*size+index+1,original,issues:trainingPairIssues(original)}))};
}
