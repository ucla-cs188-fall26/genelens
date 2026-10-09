import crypto from 'node:crypto';
import {lookupAlphaFoldCoordinates} from './structure-files.js';
import {lookupAlphaFold} from './alphafold.js';
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const bytes=value=>Buffer.byteLength(JSON.stringify(value));
/** Evidence is separate from the sequence document and never executes predictions. */
export async function retrieveStructureEvidence(workspace,{accession,entryId},persist,fetcher=fetch,{maxMapBytes=3_000_000,maxTotalBytes=8_000_000,maxRecords=32}={}) {
  const state=workspace.state;
  const origin=structuredClone({workspaceId:workspace.id,revision:workspace.revision,sequenceRevision:state.sequenceRevision??null,assembly:state.genome,contig:state.chrom,start0:state.start,sequenceHash:hash(state.sequence),capturedAt:new Date().toISOString()});
  const result=await lookupAlphaFoldCoordinates(accession,entryId,fetcher);
  const metadata=(await lookupAlphaFold(accession,fetcher)).find(record=>record.entryId===entryId);
  const coordinateMapHash=hash(result.coordinateMap),id=hash({entryId,coordinateMapHash,origin:{...origin,capturedAt:undefined}});
  const previous=(workspace.structureEvidence||[]).find(record=>record.id===id);if(previous)return {evidence:previous,coordinateMap:result.coordinateMap};
  const evidence={schema:'biolens-structure-evidence/1',id,recordedAt:new Date().toISOString(),origin,record:structuredClone(metadata),provenance:result.provenance,coordinateMapHash,coordinateMap:null,content:'remote-reference-only',availability:'retrieved-at-recorded-time',resolver:result.provenance.url,applicability:'Original source identity recorded; correspondence must be revalidated against the current annotated protein.'};
  const existing=workspace.structureEvidence||[];
  if(bytes(result.coordinateMap)<=maxMapBytes&&bytes(existing)+bytes(evidence)+bytes(result.coordinateMap)<=maxTotalBytes){evidence.coordinateMap=result.coordinateMap;evidence.content='parsed-coordinate-map-bundled';}
  else evidence.omissionReason='Coordinate map exceeds the durable evidence byte budget; original mmCIF bytes are not bundled. Use explicit coordinate export or resolve the recorded source URL.';
  if(existing.length>=maxRecords||bytes(existing)+bytes(evidence)>maxTotalBytes)throw Object.assign(new Error('Structure evidence storage limit reached; existing evidence was preserved. Export coordinates separately.'),{status:413});
  workspace.structureEvidence=[...existing,evidence];
  try{await persist();}catch(error){workspace.structureEvidence=workspace.structureEvidence.filter(record=>record!==evidence);throw error;}
  return {evidence,coordinateMap:result.coordinateMap};
}
