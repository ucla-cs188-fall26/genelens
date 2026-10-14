import crypto from 'node:crypto';
import {boundedOptimizationInvocation} from '../shared/optimization-invocation.js';
import {verifyOptimizationInvocation} from './optimization-invocation.js';
import {transcriptContext} from '../shared/transcript-consequences.js';
import {structureResidueMapping} from '../shared/protein-context.js';
import {encodeStructureObservation} from '../shared/structure-observation-codec.js';
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const reject=message=>{throw Object.assign(Error(message),{status:400});};
/** No network, provider submission or current-source rebinding. */
export async function recordStructureCorrespondence(workspace,request,persist,{maxBytes=3_000_000,maxTotalBytes=8_000_000,maxRecords=32}={}){
 let query;try{query=boundedOptimizationInvocation(request?.query);}catch(error){reject(error.message);}
 if(!query||typeof query!=='object'||Array.isArray(query)||query.schema!=='biolens-structure-query/1'||!query.input||typeof query.input!=='object'||Array.isArray(query.input)||!query.input.codonSourceContext)reject('Missing original structure query.');
 const invocation=verifyOptimizationInvocation(workspace,query.invocation,{kind:'codon',input:query.input});
 if(invocation?.scope!=='sequence')reject('Structure query has no verified original source.');
 const evidence=(workspace.structureEvidence||[]).find(record=>record.id===request.evidenceId);
 if(!evidence?.record||!evidence.coordinateMap||evidence.coordinateMapHash!==request.coordinateMapHash||hash(evidence.coordinateMap)!==evidence.coordinateMapHash)reject('Stored structure coordinate evidence is unavailable or changed.');
 const source=query.input.codonSourceContext;
 const context=transcriptContext({...invocation.context,analysisReferenceSegments:source.referenceSegments},source.transcript);
 let alignment=null;
 if(query.alignment){
  const supplied=query.alignment,job=(workspace.proteinSearchJobs||[]).find(job=>job.id===supplied.jobId),hit=job?.hits?.find(hit=>hit.accession===supplied.accession),hsp=hit?.alignments?.find(hsp=>hsp.id===supplied.hsp?.id);
  const protein=context.protein?.endsWith('*')?context.protein.slice(0,-1):context.protein;
  if(!job||job.status!=='completed'||job.sequence!==supplied.querySequence||job.sequence!==protein||supplied.accession!==(evidence.record.uniprotAccession||evidence.record.accession)||!hsp||hash(hsp)!==hash(supplied.hsp))reject('Alignment does not match an immutable recorded protein-search result and original query protein.');
  alignment={jobId:job.id,querySequence:job.sequence,accession:hit.accession,hsp:structuredClone(hsp)};
 }
 const mapping=structureResidueMapping({...evidence.record,coordinateMap:evidence.coordinateMap},context,{alignment});
 const validationScope={workingConstruct:'Original DNA, stable mapping and identity verified against authoritative workspace history.',transcript:'Declared transcript annotation model; source biological annotation truth is not independently verified.',referenceFlanks:source.referenceSegments.length?'Declared literal reference context and source version, not independently verified beyond the stored construct baseline.':'No external reference flanks used.',referenceFlanksHash:hash(source.referenceSegments),sourceVersion:source.source.sourceVersion};
 const snapshot={schema:'biolens-structure-correspondence/1',verification:'authoritative-query-and-coordinate-evidence',validationScope,query:{...query,invocation,alignment},queryContext:context,entryId:evidence.record.entryId,evidenceId:evidence.id,coordinateMapHash:evidence.coordinateMapHash,mapping,retrievalOrigin:evidence.origin,queryOrigin:{workspaceId:workspace.id,revision:invocation.workspaceRevision,eventCount:invocation.eventCount,headEventId:invocation.headEventId}};
 const id=hash(snapshot);
 const observation=await encodeStructureObservation({...snapshot,id,recordedAt:new Date().toISOString(),observedRevision:workspace.revision});
 const existing=workspace.structureCorrespondences||[];const previous=existing.find(item=>item.id===id);if(previous)return previous;
 const size=value=>Buffer.byteLength(JSON.stringify(value));
 if(size(observation)>maxBytes||size(existing)+size(observation)>maxTotalBytes||existing.length>=maxRecords)throw Object.assign(Error('Structure correspondence storage budget exceeded; existing evidence and explicit export remain available.'),{status:413});
 workspace.structureCorrespondences=[...existing,observation];try{await persist();}catch(error){workspace.structureCorrespondences=(workspace.structureCorrespondences||[]).filter(record=>record.id!==observation.id);throw error;}return observation;
}
