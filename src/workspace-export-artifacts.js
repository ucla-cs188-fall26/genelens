import {describeWorkspaceExports} from '../shared/workspace-export-catalog.js';
import {projectExportState,projectFastaExport} from '../shared/project-fasta.js';
import {exportAnnotationBed,reviewAnnotationBed} from '../shared/annotation-export.js';
import {exportVariantVcf,reviewVariantVcf} from '../shared/variant-export.js';
import {createProjectArchive} from '../shared/project-archive.js';
import {serializeProjectArchive} from '../shared/archive-download.js';
import {serializeRetainedOriginalRecords} from '../shared/original-records-export.js';
import {resolveFeatureContext} from '../shared/feature-context.js';

const requireCurrent=predicate=>{if(predicate()!==true)throw Error('This export snapshot is no longer current.');};
export async function prepareWorkspaceArchiveBundle({work,viewedState,historyIndex=null,draft=null,automatic={},readStructures,signal,isCurrent=()=>true}){
 requireCurrent(isCurrent);
 const capturedWork=structuredClone(work),capturedOptions=structuredClone({...automatic,viewedState,historyIndex,draft:draft?.owner===work.id?draft:null});
 const documentCapturedAt=new Date().toISOString();
 try{
  requireCurrent(isCurrent);const structures=await readStructures(work.id,{signal});requireCurrent(isCurrent);
  if(!Array.isArray(structures))throw Error('Invalid structure evidence response.');
  capturedWork.structureEvidence=structures;
  capturedWork.structureEvidenceFetch={status:'retrieved',documentCapturedAt,observedAt:new Date().toISOString(),documentRevision:capturedWork.revision,note:'Evidence fetched after document capture; each snapshot retains its own original identity, not an atomic document/evidence snapshot.'};
 }catch(error){
  requireCurrent(isCurrent);
  capturedWork.structureEvidenceFetch={status:'unavailable',documentCapturedAt,observedAt:new Date().toISOString(),documentRevision:capturedWork.revision,error:error.message,lastKnownSnapshot:Array.isArray(capturedWork.structureEvidence),note:'Export retains last-known evidence when available. Missing evidence is unknown, not an assertion that no structures exist.'};
 }
 requireCurrent(isCurrent);const bundle=await createProjectArchive(capturedWork,capturedOptions);requireCurrent(isCurrent);
 return bundle;
}

// Capture references to original immutable document/run values, not current tool
// inputs. Expensive cloning/serialization and external reads wait for Download.
export function captureWorkspaceExportSnapshot({work,viewedState,historyIndex=null,draft=null,automatic={},selected=null,originalRecordsScope=null,recovery=[],recoveryError=null,readStructures,isCurrent}){
 requireCurrent(isCurrent);
 const state=projectExportState(work,historyIndex),descriptors=describeWorkspaceExports({work,historyIndex,draft});
 const current=()=>{try{return isCurrent()===true;}catch{return false;}};
 const generators={
  'export.workspace':async context=>({name:'biolens-workspace.json',text:serializeProjectArchive(await prepareWorkspaceArchiveBundle({work,viewedState,historyIndex,draft,automatic,readStructures,signal:context.signal,isCurrent:context.isCurrent})),type:'application/json'}),
  'export.fasta':()=>({name:'sequence.fasta',text:projectFastaExport(work,historyIndex),type:'text/plain'}),
  'export.annotations':()=>({name:'annotations.bed',text:exportAnnotationBed(state,work.id),type:'text/plain'}),
  'export.vcf':()=>({name:'working-copy-difference.vcf',text:exportVariantVcf(state),type:'text/plain'})
 };
 const rows=descriptors.map(row=>Object.freeze({...row,...(row.id==='export.annotations'?{review:()=>reviewAnnotationBed(state)}:{}),...(row.id==='export.vcf'?{review:()=>reviewVariantVcf(state)}:{}),...(row.id==='export.vcf'&&state.genome==='custom'?{enabled:false,reason:'VCF export requires a verified reference window and matching reference mapping.'}:{}),prepare:generators[row.id]}));
 const records=selected?.details?.aggregation?.originalFeatures;
 if(Array.isArray(records)){
  const sourceCurrent=()=>{try{return current()&&originalRecordsScope?.isCurrent(selected,records)===true&&current();}catch{return false;}};
  const available=sourceCurrent();
  const context=resolveFeatureContext(selected,{genome:state.genome,chrom:state.chrom,tracks:state.tracks});
  const version=Object.hasOwn(selected,'sourceVersion')?selected.sourceVersion:selected.sourceContext?.sourceVersion??null;
  const scope=context.status==='available'?{workspaceId:work.id,revision:historyIndex??work.revision,assembly:context.genome,contig:context.chrom,start:context.start,end:context.end,domain:context.domain,boundary:context.boundary===true,sourceVersion:version}:null;
  rows.push(Object.freeze({id:'export.selected-originals',group:'Selected evidence',label:'Selected retained original observations',format:'JSON',filename:'biolens-retained-original-records.json',scope,scopeReason:context.status==='available'?null:context.reason,enabled:available,reason:available?null:'Select a current evidence summary in Inspector before exporting its retained observations.',description:`${records.length} retained occurrences in original order, including repeats and unknown fields. The declared summary count is separate from retained observations; biological completeness is not established. Current source/selection ownership is required.`,isCurrent:sourceCurrent,prepare:()=>({name:'biolens-retained-original-records.json',text:serializeRetainedOriginalRecords(selected,records),type:'application/json'})}));
 }
 for(const [key,label]of [['analyses','Analysis'],['researchRuns','Research'],['models','Model'],['designs','Generation']]){
  const values=state[key];if(!Array.isArray(values))continue;
  values.forEach((record,index)=>{
   const manifest=record?.manifest,id=record?.id??manifest?.id??`legacy occurrence ${index+1}`,source=manifest?.source;
   rows.push(Object.freeze({id:`export.record.${key}.${index}`,group:'Analysis run',label:`${label}: ${String(record?.kind??manifest?.module??id)}`,format:'JSON',filename:`biolens-${key}-${index+1}.json`,description:`Original recorded ${label.toLowerCase()} occurrence ${index+1}, ID ${String(id)}, in ${historyIndex===null?'saved':`historical revision ${historyIndex}`} workspace ${work.id}. ${source?`Declared run source: ${source.assembly??'unknown assembly'}/${source.contig??'unknown contig'}, sequence revision ${source.revision??'not recorded'}.`:manifest?.scope==='scenario'?'Scenario run with no sequence source.':'Original run source is not recorded.'} Includes the complete original recorded object and manifest; excludes newer tool drafts. Referenced external model/provider files are not fetched.`,prepare:()=>({name:`biolens-${key}-${index+1}.json`,text:JSON.stringify(record,null,2),type:'application/json'})}));
  });
 }
 if(!recoveryError)rows.push(Object.freeze({id:'export.recovery',group:'Recovery originals',label:'Original retained operations',format:'JSON',filename:'biolens-pending-operations.json',description:`${recovery.length} captured actor/workspace recovery entries, with original requests, status and unknown outcomes. This download does not submit, archive, reconcile or cancel an operation.`,prepare:()=>({name:'biolens-pending-operations.json',text:JSON.stringify(recovery,null,2),type:'application/json'})}));
 return Object.freeze({label:`Workspace ${work.id} · ${historyIndex===null?`saved revision ${work.revision}`:`historical revision ${historyIndex}`}`,rows:Object.freeze(rows),isCurrent:current,emptyReasons:{'Selected evidence':'Select an evidence summary in Inspector to export its retained original observations.','Analysis run':'No runs are recorded in this document snapshot. External provider jobs remain in Activity; this catalog does not fetch their files.','Recovery originals':recoveryError?`Recovery originals could not be read: ${recoveryError}. Open Recovery to inspect the storage status.`:'No captured recovery records.'}});
}
