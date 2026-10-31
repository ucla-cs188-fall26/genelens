import {readLosslessJSONObject} from './lossless-json-object.js';
import {readLosslessJSONPath} from './lossless-json-path.js';
import {editLosslessArrayField} from './lossless-array-fields.js';
/** Explicit original-marker pair membership; no linkage is inferred. */
export function editVariantLinkageMembership(input,{firstIndex,secondIndex,removeIndex}={}){
 try{
  const {model}=readLosslessJSONObject(input),markers=JSON.parse(readLosslessJSONPath(input,['snps']));
  if(!Array.isArray(markers))throw Error('Supply original markers in Advanced JSON.');
  const marker=index=>{if(!Number.isSafeInteger(index)||index<0||index>=markers.length)throw Error('Choose an existing supplied marker.');const id=markers[index]?.id,original=readLosslessJSONObject(readLosslessJSONPath(input,['snps',index]));if(typeof id!=='string'||!id||markers.filter(row=>row?.id===id).length!==1||original.entries.filter(entry=>entry.key==='id').length!==1)throw Error('The selected marker needs one unique nonempty string identity.');return id;};
  const supplied=Object.hasOwn(model,'linkageConflicts'),pairs=supplied?JSON.parse(readLosslessJSONPath(input,['linkageConflicts'])):null;
  if(pairs!==null&&!Array.isArray(pairs))throw Error('Original linkage conflicts must be an array or null. Review Advanced JSON.');
  if(removeIndex!==undefined){if(!Array.isArray(pairs)||!Number.isSafeInteger(removeIndex)||removeIndex<0||removeIndex>=pairs.length)throw Error('Choose an exact original conflict occurrence.');const pair=pairs[removeIndex];if(!Array.isArray(pair)||pair.length!==2||pair.some(id=>typeof id!=='string'||!id))throw Error('Repair this unsupported pair in Advanced JSON.');for(const id of pair)marker(markers.findIndex(row=>row?.id===id));return {ok:true,text:editLosslessArrayField(input,'linkageConflicts','remove',{index:removeIndex})};}
  const a=marker(firstIndex),b=marker(secondIndex);if(a===b)throw Error('Choose two distinct supplied markers.');
  if(pairs?.some(pair=>!Array.isArray(pair)||pair.length!==2||pair.some(id=>typeof id!=='string'||!id)))throw Error('Repair unsupported original conflict rows in Advanced JSON before adding a pair.');
  if(pairs?.some(([x,y])=>x===a&&y===b||x===b&&y===a))throw Error('This unordered pair already has a linkage conflict.');
  return {ok:true,text:editLosslessArrayField(input,'linkageConflicts','append',{value:[a,b],create:true,nullAsMissing:true})};
 }catch(error){return {ok:false,text:input,error:error.message};}
}
