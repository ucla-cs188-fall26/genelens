import {parseImport} from '../shared/import-format.js';
import {materializeVcfRegion,prepareImportedGenotypeAnalysis,prepareCompactVariantRequest} from '../shared/vcf-materialization.js';
import {verifyProjectArchive} from '../shared/project-archive.js';
self.onmessage=async({data})=>{
  try{const result=data.operation==='vcf-region'?await materializeVcfRegion(data.track,data.range):data.operation==='variant-request'?await prepareCompactVariantRequest(data.input):data.operation==='genotypes'?await prepareImportedGenotypeAnalysis(data.input):parseImport(data.text,data.options);if(result.format==='project')await verifyProjectArchive(result.project);self.postMessage({id:data.id,result});}
  catch(error){self.postMessage({id:data.id,error:error.message||'Import validation failed.'});}
};
