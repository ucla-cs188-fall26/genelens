import {readGuideDatasetFields} from './guide-dataset-fields.js';
import {readLosslessJSONObject} from './lossless-json-object.js';
import {readLosslessJSONPath} from './lossless-json-path.js';
import {editLosslessArrayField} from './lossless-array-fields.js';
const identity=(key,row)=>key==='targets'&&typeof row==='string'?row:row&&typeof row==='object'&&!Array.isArray(row)?row.id:null;
export function editGuideTargetMembership(input,kind,operation,{candidateIndex,targetIndex}={}){
 try{
  const datasets={targets:readGuideDatasetFields(input,kind,'targets'),candidates:readGuideDatasetFields(input,kind,'candidates')};for(const data of Object.values(datasets))if(!data.ok)throw Error(data.error);
  const chosen={};for(const [key,index]of [['targets',targetIndex],['candidates',candidateIndex]]){const rows=datasets[key].rows;if(!Number.isSafeInteger(index)||index<0||index>=rows.length)throw Error('Choose an exact original target and candidate occurrence.');const row=rows[index],id=identity(key,row);if(typeof id!=='string'||!id||rows.filter(value=>identity(key,value)===id).length!==1)throw Error('The selected '+key+' row requires one unique original string identity.');if(typeof row!=='string'&&readLosslessJSONObject(readLosslessJSONPath(input,[key,index])).entries.filter(entry=>entry.key==='id').length!==1)throw Error('The selected original row identity is ambiguous.');chosen[key]=id;}
  const path=['candidates',candidateIndex],candidate=readLosslessJSONObject(readLosslessJSONPath(input,path)),fields=candidate.entries.filter(entry=>entry.key==='targets');if(fields.length>1)throw Error('Duplicate original candidate target links are ambiguous.');const links=candidate.model.targets;if(fields.length&&links!==null&&!Array.isArray(links))throw Error('The original candidate target links must be an array or explicit null.');const occurrences=Array.isArray(links)?links.map((id,index)=>id===chosen.targets?index:-1).filter(index=>index>=0):[];if(occurrences.length>1)throw Error('The selected target has multiple original candidate-link occurrences; review the exact original array in Advanced JSON.');
  if(operation==='link'){if(occurrences.length)return {ok:true,text:input};return {ok:true,text:editLosslessArrayField(input,[...path,'targets'],'append',{value:chosen.targets,create:true,nullAsMissing:true})};}
  if(operation!=='unlink')throw Error('Choose an explicit candidate-target link action.');if(!occurrences.length)throw Error('The selected original target is not linked to this candidate.');return {ok:true,text:editLosslessArrayField(input,[...path,'targets'],'remove',{index:occurrences[0]})};
 }catch(error){return {ok:false,text:input,error:error.message};}
}
