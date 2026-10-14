import test from 'node:test';import assert from 'node:assert/strict';
import {retrieveStructureEvidence} from '../server/structure-evidence.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {archiveSupplement} from '../shared/archive-format.js';
const cif='data_x\nloop_\n_pdbx_poly_seq_scheme.asym_id\n_pdbx_poly_seq_scheme.seq_id\n_pdbx_poly_seq_scheme.mon_id\nA 1 MET\n';
const entryId='AF-Q8N158-F1',accession='Q8N158';
const fetcher=async url=>url.includes('/api/')?Response.json([{entryId,uniprotAccession:accession,uniprotSequence:'M',uniprotStart:1,uniprotEnd:1,cifUrl:`https://alphafold.ebi.ac.uk/files/${entryId}-model_v6.cif`}]):new Response(cif);
const workspace=()=>({id:'test',revision:2,events:[],state:{sequence:'ATG',reference:'ATG',genome:'hg38',chrom:'chr1',start:9}});
test('retrieved coordinate evidence survives serialization and coherent archive without sequence mutation',async()=>{
  const work=workspace(),before=structuredClone(work.state);let saved;
  const result=await retrieveStructureEvidence(work,{accession,entryId},async()=>{saved=JSON.stringify(work);},fetcher);
  assert.equal(result.evidence.content,'parsed-coordinate-map-bundled');assert.deepEqual(work.state,before);assert.equal(work.revision,2);assert.equal(work.events.length,0);
  const reloaded=JSON.parse(saved);assert.equal(reloaded.structureEvidence[0].coordinateMap.chains[0].sequence,'M');assert.match(reloaded.structureEvidence[0].coordinateMapHash,/^[a-f0-9]{64}$/);
  await retrieveStructureEvidence(work,{accession,entryId},async()=>{},fetcher);assert.equal(work.structureEvidence.length,1);
  const bundle=await createProjectArchive(reloaded);assert.equal(await verifyProjectArchive(bundle),true);assert.equal(archiveSupplement(bundle,'structureEvidence')[0].origin.start0,9);assert.equal(bundle.archive.sections.externalArtifacts.structureSnapshots[0].rawFileContent,'not-bundled');assert.equal(bundle.archive.sections.externalArtifacts.structureSnapshots[0].content,'parsed-coordinate-map-bundled');
  reloaded.structureEvidenceFetch={status:'unavailable',error:'offline',lastKnownSnapshot:true};const offline=await createProjectArchive(reloaded);assert.equal(archiveSupplement(offline,'structureEvidence').length,1);assert.equal(archiveSupplement(offline,'structureEvidenceFetch').status,'unavailable');assert.equal(await verifyProjectArchive(offline),true);
});
test('oversized maps become explicit remote references; storage failure preserves prior evidence',async()=>{
  const work=workspace();const result=await retrieveStructureEvidence(work,{accession,entryId},async()=>{},fetcher,{maxMapBytes:1});assert.equal(result.evidence.coordinateMap,null);assert.equal(result.evidence.content,'remote-reference-only');assert.ok(result.coordinateMap.chains.length);assert.match(result.evidence.omissionReason,/not bundled/);
  work.revision++;await assert.rejects(retrieveStructureEvidence(work,{accession,entryId},async()=>{throw new Error('disk full');},fetcher),/disk full/);assert.equal(work.structureEvidence.length,1);
  work.revision++;await assert.rejects(retrieveStructureEvidence(work,{accession,entryId},async()=>{},fetcher,{maxRecords:1}),/limit/);assert.equal(work.structureEvidence.length,1);
});
