const text=value=>typeof value==='string'&&value.trim()?value:null;
const count=value=>Number.isSafeInteger(value)&&value>=0?value:null;
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)?value:null;
function timestamp(value){
  if(typeof value!=='number'&&!(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)))return null;
  if(typeof value==='number'&&!Number.isFinite(value))return null;
  try{const result=new Date(value).toISOString();return typeof value==='string'&&result.slice(0,19)!==value.slice(0,19)?null:result;}catch{return null;}
}

/** Read only recorded model metadata. This is not a validation of datasets,
 * training quality, model identity or applicability to current working DNA. */
export function completedModelPresentation(value){
  const model=value&&typeof value==='object'&&!Array.isArray(value)?value:{},issues=[];
  function agree(first,second,label){
    if(first!==null&&second!==null&&first!==second){issues.push(`${label} conflict between recorded sources.`);return null;}
    return first??second;
  }
  const id=text(model.id),name=text(model.name);
  const baseModel=agree(text(model.baseModel),text(model.metrics?.baseModel),'Base model');
  const baseRevision=text(model.metrics?.baseModelRevision),method=text(model.manifest?.modelVersion);
  const inputs=model.manifest?.inputs;
  const trainingPairs=agree(Array.isArray(inputs?.pairs)?inputs.pairs.length:null,count(model.metrics?.pairs),'Training pair count');
  const validationPairs=agree(Array.isArray(inputs?.validationPairs)?inputs.validationPairs.length:null,count(model.metrics?.validationPairs),'Validation pair count');
  const inputHash=agree(hash(model.manifest?.inputHash),hash(model.inputHash),'Input hash');
  const completedAt=timestamp(model.completedAt),createdAt=timestamp(model.createdAt),steps=count(model.metrics?.steps);
  const label=`${name?name+' · ':''}Training run ${id??'(identity unavailable)'} · ${baseModel??'base model unavailable'} · ${baseRevision?'revision '+baseRevision.slice(0,12)+(baseRevision.length>12?'…':''):'base revision unavailable'} · ${trainingPairs??'unknown'} training / ${validationPairs??'unknown'} validation pairs · ${steps??'unknown'} recorded steps · ${completedAt?'completed '+completedAt:'completion unavailable'}`;
  return {id,name,baseModel,baseRevision,method,trainingPairs,validationPairs,inputHash,completedAt,createdAt,steps,label,issues};
}
