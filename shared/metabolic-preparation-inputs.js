import {readLosslessJSONObject} from './lossless-json-object.js';
import {patchLosslessJSONPath,readLosslessJSONPath} from './lossless-json-path.js';
function finite(raw){if(typeof raw!=='string'||! /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw.trim())||!Number.isFinite(Number(raw)))throw Error('Finish an explicit finite metabolic coefficient or bound.');return Number(raw);}
function reactionIndex(input,model,id){if(typeof id!=='string'||!id||!Array.isArray(model.reactions)||model.reactions.filter(row=>row?.id===id).length!==1)throw Error('Choose one unique original reaction identity.');readLosslessJSONPath(input,['reactions']);const index=model.reactions.findIndex(row=>row?.id===id);if(readLosslessJSONObject(readLosslessJSONPath(input,['reactions',index])).entries.filter(entry=>entry.key==='id').length!==1)throw Error('The selected original reaction identity is ambiguous.');return index;}
function mapEntry(input,parentPath,map,key,value){const original=readLosslessJSONObject(readLosslessJSONPath(input,parentPath)),matches=original.entries.filter(entry=>entry.key===map);if(matches.length>1)throw Error('The selected original coefficient map is ambiguous.');const data=original.model[map];if(!matches.length||data===null)return patchLosslessJSONPath(input,[...parentPath,map],{[key]:value});if(typeof data!=='object'||Array.isArray(data))throw Error('The original coefficient map must be an object or explicit null.');return patchLosslessJSONPath(input,[...parentPath,map,key],value);}
export function editMetabolicPreparation(input,operation,{reactionId,metaboliteId,coefficient,constraintIndex,operator,rhs}={}){
 try{
  const {model}=readLosslessJSONObject(input);
  if(operation==='set-stoichiometry'){
   const index=reactionIndex(input,model,reactionId);readLosslessJSONPath(input,['metabolites']);if(typeof metaboliteId!=='string'||!metaboliteId||!Array.isArray(model.metabolites)||model.metabolites.filter(value=>value===metaboliteId).length!==1)throw Error('Choose one unique original declared metabolite identity.');return {ok:true,text:mapEntry(input,['reactions',index],'stoichiometry',metaboliteId,finite(coefficient))};
  }
  if(!['set-constraint-coefficient','set-constraint-operator','set-constraint-rhs'].includes(operation))throw Error('Choose an explicit original metabolic input action.');readLosslessJSONPath(input,['constraints']);if(!Array.isArray(model.constraints)||!Number.isSafeInteger(constraintIndex)||constraintIndex<0||constraintIndex>=model.constraints.length)throw Error('Choose an exact original linear constraint occurrence.');const path=['constraints',constraintIndex];readLosslessJSONObject(readLosslessJSONPath(input,path));
  if(operation==='set-constraint-coefficient'){reactionIndex(input,model,reactionId);return {ok:true,text:mapEntry(input,path,'coefficients',reactionId,finite(coefficient))};}
  if(operation==='set-constraint-operator'){if(!['<=','>=','='].includes(operator))throw Error('Choose one original supported linear comparison.');return {ok:true,text:patchLosslessJSONPath(input,[...path,'op'],operator)};}
  return {ok:true,text:patchLosslessJSONPath(input,[...path,'rhs'],finite(rhs))};
 }catch(error){return {ok:false,text:input,error:error.message};}
}
