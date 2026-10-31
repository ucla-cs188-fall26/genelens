import {parseImport} from '../shared/import-format.js';
import {IMPORT_CONTEXT_SCHEMA,createImportContext,partitionImportedRecords,customImportBaseline,importReferenceBaseline} from '../shared/import-source-context.js';

export async function prepareImportedTracks({request,workspace,readContigs,datasetId,vcfStorage}){
 const context=request.context;
 const fail=(message,status=409)=>{throw Object.assign(new Error(message),{status});};
 if(!context||context.schema!==IMPORT_CONTEXT_SCHEMA)fail('Explicit import preview context is required. Preview this import again.',400);
 if(!['bed','gff3','gtf','vcf'].includes(request.format)||context.format!==request.format)fail('A resolved explicit interval format is required. Preview this import again.',400);
 if(!Number.isSafeInteger(context.revision)||context.revision<0||typeof request.text!=='string'||request.text.length>10_000_000||typeof request.name!=='string'||request.name.length>120)fail('Invalid import preview payload.',400);
 if(context.workspaceId!==workspace.id||context.revision!==workspace.revision||request.revision!==context.revision)fail('Workspace changed. Preview this import again.');
 if(!['declared-assembly','unresolved'].includes(context.coordinatePolicy)||context.coordinatePolicy==='unresolved'&&context.assembly!==null||context.coordinatePolicy==='declared-assembly'&&(typeof context.assembly!=='string'||!/^[\w.-]{1,80}$/.test(context.assembly)))fail('Invalid declared import assembly.',400);
 let contigs=null,minimums;
 if(context.assembly==='custom'){
  if(workspace.state.genome!=='custom')fail('Custom import context no longer matches its working document.');
  const baseline=customImportBaseline(workspace.state);if(!baseline)fail('Original custom baseline unavailable. Choose unresolved assembly explicitly.',400);
  ({contigs,minimums}=baseline);
 }else if(context.assembly)contigs=Object.fromEntries((await readContigs(context.assembly)).map(c=>[c.name,c.size]));
 const reference=importReferenceBaseline(workspace.state,context.assembly);
 const expected=await createImportContext({workspaceId:workspace.id,revision:context.revision,assembly:context.assembly,contigs,minimums,format:request.format,name:request.name,text:request.text,reference});
 for(const key of Object.keys(expected))if(context[key]!==expected[key])fail(`Import ${key} changed since preview. Preview this import again.`);
 if(context.revision!==workspace.revision)fail('Workspace changed while validating the import. Preview it again.');
 const parsed=parseImport(request.text,{format:context.format,assembly:context.assembly,allowUnresolved:context.coordinatePolicy==='unresolved',contigs:contigs||undefined,minimums,name:context.name,reference,vcfStorage:vcfStorage??request.vcfStorage,vcfRange:request.vcfRange});
 if(!parsed.records)fail('Choose an interval format for track import.',400);
 const tracks=partitionImportedRecords(parsed,context,datasetId);
 if(tracks.length>1000)fail('Import contains more than 1000 contigs; split the source file explicitly.',400);
 return {tracks,context,recordCount:parsed.recordCount??parsed.records.length};
}
