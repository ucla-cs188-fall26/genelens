import {readLosslessJSONObject} from './lossless-json-object.js';
import {readLosslessJSONPath,patchLosslessJSONPath,removeLosslessJSONObjectField,replaceLosslessJSONPathRaw} from './lossless-json-path.js';

/** Edit one explicitly chosen original sample/marker cell; never infer a call. */
export function patchVariantPanelGenotype(input,{markerIndex,sampleIndex,value,remove=false}){
 try{
  const {model}=readLosslessJSONObject(input);
  const samples=JSON.parse(readLosslessJSONPath(input,['samples']));
  if(!Array.isArray(samples)||!Number.isSafeInteger(sampleIndex)||sampleIndex<0||sampleIndex>=samples.length)throw Error('Choose an existing sample.');
  const sample=samples[sampleIndex];
  if(typeof sample!=='string'||!sample||samples.filter(item=>item===sample).length!==1)throw Error('The selected sample needs one unique string identity.');
  const rows=model.snps;
  if(!Array.isArray(rows)||!Number.isSafeInteger(markerIndex)||markerIndex<0||markerIndex>=rows.length)throw Error('Choose an existing marker.');
  const marker=rows[markerIndex],path=['snps',markerIndex],original=readLosslessJSONObject(readLosslessJSONPath(input,path));
  if(typeof marker?.id!=='string'||!marker.id||rows.filter(row=>row?.id===marker.id).length!==1||original.entries.filter(entry=>entry.key==='id').length!==1)throw Error('The selected marker needs one unique string identity.');
  const supplied=Object.hasOwn(marker,'genotypes'),mapPath=[...path,'genotypes'];
  const raw=supplied?readLosslessJSONPath(input,mapPath):null,calls=supplied?JSON.parse(raw):null;
  if(calls!==null&&(typeof calls!=='object'||Array.isArray(calls)))throw Error('The original genotype calls must be an object or null. Review Advanced JSON.');
  if(remove){
   if(calls===null)return {ok:true,text:input};
   const next=removeLosslessJSONObjectField(raw,sample);
   return {ok:true,text:next===raw?input:replaceLosslessJSONPathRaw(input,mapPath,next)};
  }
  if(typeof value!=='string'||! /^[012]$/.test(value.trim()))throw Error('Enter an explicit allele dosage of 0, 1 or 2. Empty input is not a missing call.');
  const dosage=Number(value.trim());
  return {ok:true,text:calls===null?patchLosslessJSONPath(input,mapPath,{[sample]:dosage}):patchLosslessJSONPath(input,[...mapPath,sample],dosage)};
 }catch(error){return {ok:false,text:input,error:error.message};}
}
