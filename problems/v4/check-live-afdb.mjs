import assert from 'node:assert/strict';
import {lookupAlphaFold,alphaFoldConfig} from '../../server/alphafold.js';
import {lookupAlphaFoldCoordinates} from '../../server/structure-files.js';

// Read-only public-provider smoke test. No jobs, user sequences, or credentials
// are submitted, and no user workspace or on-disk dataset is changed.
const accession='P68871',started=performance.now();
const records=await lookupAlphaFold(accession);
const metadata=records.find(record=>record.entryId==='AF-P68871-F1');
assert.ok(metadata,'Expected public structure entry');
assert.equal(metadata.uniprotAccession,accession);
const result=await lookupAlphaFoldCoordinates(accession,metadata.entryId);
const chain=result.coordinateMap.chains.find(chain=>chain.sequence===metadata.uniprotSequence);
assert.ok(chain,'Parsed polymer sequence must match the returned database sequence');
assert.equal(chain.sequenceComplete,true);
assert.equal(chain.sequenceAmbiguous,false);
assert.ok(result.coordinateMap.atomCount>0);
assert.ok(chain.residues.some(residue=>residue.atoms.some(atom=>atom.coordinateAvailable)));
assert.equal(result.provenance.metadataVersion,metadata.latestVersion);
console.log(JSON.stringify({checkedAt:new Date().toISOString(),elapsedMs:performance.now()-started,accession,entryId:metadata.entryId,metadataVersion:metadata.latestVersion,sequenceLength:chain.sequence.length,chain:chain.labelAsymId,missingResidues:chain.missingLabelSeqIds.length,atomCount:result.coordinateMap.atomCount,unassignedAtoms:result.coordinateMap.unassignedAtoms,sha256:result.provenance.sha256,bytes:result.provenance.bytes,url:result.provenance.url,af3Configured:alphaFoldConfig().configured,scope:'Live public metadata and mmCIF retrieval/parser only; no AF3 submission, BLAST, GPU, or scientific validation.'},null,2));
