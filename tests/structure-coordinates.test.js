import test from 'node:test';
import assert from 'node:assert/strict';
import {parseStructureCoordinates,structureCoordinateAvailability} from '../shared/structure-coordinates.js';
import {structureResidueMapping} from '../shared/protein-context.js';
import {parseGappedProteinHsps} from '../shared/protein-alignment.js';
import {lookupAlphaFoldCoordinates} from '../server/structure-files.js';

export const structure=`data_example
_entry.id 'loop_'
_struct.title
;A multiline title
with # literal comment text
;
loop_
_pdbx_poly_seq_scheme.asym_id
_pdbx_poly_seq_scheme.entity_id
_pdbx_poly_seq_scheme.seq_id
_pdbx_poly_seq_scheme.mon_id
_pdbx_poly_seq_scheme.auth_seq_num
_pdbx_poly_seq_scheme.pdb_strand_id
_pdbx_poly_seq_scheme.pdb_ins_code
A 1 1 MET 10 X .
A 1 2 GLY ? X ?
A 1 3 ALA 10 X A
loop_
_atom_site.id
_atom_site.label_atom_id
_atom_site.type_symbol
_atom_site.label_alt_id
_atom_site.label_comp_id
_atom_site.label_asym_id
_atom_site.label_entity_id
_atom_site.label_seq_id
_atom_site.auth_asym_id
_atom_site.auth_seq_id
_atom_site.pdbx_PDB_ins_code
_atom_site.Cartn_x
_atom_site.Cartn_y
_atom_site.Cartn_z
_atom_site.occupancy
_atom_site.pdbx_PDB_model_num
1 CA C A MET A 1 1 X 10 . 1 2 3 0.6 1
2 CA C B MET A 1 1 X 10 . 2 3 4 0.4 1
3 CA C . MET A 1 1 X 10 . 3 4 5 1 2
4 CA C . ALA A 1 3 X 10 A 4 5 6 1 1
5 CA C . GLY A 1 2 X 11 . 7 8 9 0 1
#
`;
test('mmCIF retains label/auth numbering, insertion codes, alternate locations, models and internal missing positions',()=>{
  const result=parseStructureCoordinates(structure),chain=result.chains[0];
  assert.equal(result.atomCount,5);assert.equal(chain.sequence,'MGA');assert.equal(chain.sequenceComplete,true);
  assert.equal(chain.labelAsymId,'A');assert.deepEqual(chain.authAsymIds,['X']);
  assert.deepEqual(chain.missingLabelSeqIds,[2]);
  assert.deepEqual(chain.residues[0].atoms.map(atom=>[atom.altId,atom.model,atom.occupancy]),[['A',1,.6],['B',1,.4],[null,2,1]]);
  assert.equal(chain.residues[2].authSeqId,'10');assert.equal(chain.residues[2].insertionCode,'A');
  assert.deepEqual(chain.availabilityByModel.find(item=>item.model===2).availableLabelSeqIds,[1]);
  assert.equal(result.sequenceMapping,'unvalidated');
});
test('entity sequence fallback joins explicit chain identity; atom rows alone never fabricate polymer coverage',()=>{
  const atoms=structure.slice(structure.indexOf('loop_\n_atom_site'));
  const result=parseStructureCoordinates('data_fallback\nloop_\n_struct_asym.id\n_struct_asym.entity_id\nA 1\nloop_\n_entity_poly_seq.entity_id\n_entity_poly_seq.num\n_entity_poly_seq.mon_id\n1 1 MET\n1 2 GLY\n1 3 ALA\n'+atoms);
  assert.equal(result.chains[0].sequence,'MGA');assert.equal(result.chains[0].sequenceSource,'entity_poly_seq+struct_asym');
  const unavailable=parseStructureCoordinates('data_atoms\n'+atoms);assert.equal(unavailable.chains[0].sequenceComplete,false);assert.equal(unavailable.chains[0].polymerSequence.length,0);
});
test('parser bounds malformed/oversized data instead of silently truncating structures',()=>{
  assert.throws(()=>parseStructureCoordinates(structure,{maxAtoms:2}),/limit/);
  assert.throws(()=>parseStructureCoordinates(structure,{maxBytes:5}),/byte limit/);
  assert.throws(()=>parseStructureCoordinates(structure+'data_second\n'),/Multiple/);
  assert.throws(()=>parseStructureCoordinates('data_bad\nloop_\n_atom_site.id\n_atom_site.label_asym_id\n1'),/Incomplete/);
  assert.throws(()=>parseStructureCoordinates('data_bad\n_entry.id "unfinished'),/Unterminated/);
});
test('target correspondence requires exact polymer identity, preserves internal missing positions and author numbering',()=>{
  const coordinateMap=parseStructureCoordinates(structure),record={uniprotSequence:'MGA',uniprotStart:1,uniprotEnd:3,coordinateMap};
  const result=structureCoordinateAvailability(record);
  assert.equal(result.status,'sequence-validated');assert.deepEqual(result.positions.map(position=>position.status),['available','missing','available']);
  assert.deepEqual(result.positions[0].chains[0].models,[1,2]);assert.equal(result.positions[2].chains[0].authSeqId,'10');assert.equal(result.positions[2].chains[0].insertionCode,'A');
  const fragment=structureCoordinateAvailability({...record,uniprotSequence:'KMGAL',uniprotStart:2,uniprotEnd:4});assert.deepEqual(fragment.positions.map(position=>position.targetIndex),[2,3,4]);
  assert.equal(structureCoordinateAvailability({...record,uniprotSequence:'MKL'}).status,'unresolved');
  assert.equal(structureCoordinateAvailability({...record,uniprotSequence:'KMGAL',uniprotStart:1,uniprotEnd:3}).status,'unresolved');
  const context={status:'ready',protein:'MGA',residues:[1,2,3].map(index=>({index,aminoAcid:'MGA'[index-1],bases:[{source:3*index},{source:3*index+1},{source:3*index+2}]}))};
  const mapping=structureResidueMapping(record,context);assert.equal(mapping.mapped[1].coordinates.status,'missing');assert.equal(mapping.mapped.length,3);assert.equal(mapping.status,'exact-sequence');
  assert.throws(()=>parseStructureCoordinates(structure.replace('0.6 1','-0.6 1')),/occupancy/);
});
test('explicit alignment coordinate availability follows target index rather than query index',()=>{
  const record={uniprotAccession:'P69905',uniprotSequence:'KMGA',uniprotStart:2,uniprotEnd:4,coordinateMap:parseStructureCoordinates(structure)};
  const context={status:'ready',protein:'MGA',residues:[1,2,3].map(index=>({index,aminoAcid:'MGA'[index-1],bases:[{source:0},{source:1},{source:2}]}))};
  const alignment={querySequence:'MGA',accession:'P69905',hsp:parseGappedProteinHsps('Score = 20 bits\nQuery 1 MGA 3\nSbjct 2 MGA 4')[0]};
  const mapping=structureResidueMapping(record,context,{alignment});assert.equal(mapping.status,'related-via-explicit-alignment');assert.deepEqual(mapping.mapped.map(residue=>[residue.targetIndex,residue.coordinates.status]),[[2,'available'],[3,'missing'],[4,'available']]);
});
test('structure retrieval validates returned entry, fixed origin, limits, checksum and immutable cache results',async()=>{
  const accession='P69905',entryId='AF-P69905-F1';let calls=0;
  const fetcher=async(url,options)=>{calls++;assert.equal(options.redirect,'error');if(url.includes('/api/prediction/'))return Response.json([{entryId,cifUrl:`https://alphafold.ebi.ac.uk/files/${entryId}-model_v6.cif`}]);return new Response(structure,{headers:{'content-type':'text/plain'}});};
  const result=await lookupAlphaFoldCoordinates(accession,entryId,fetcher);
  assert.match(result.provenance.sha256,/^[a-f0-9]{64}$/);assert.equal(result.coordinateMap.chains[0].missingLabelSeqIds[0],2);
  result.coordinateMap.chains[0].sequence='tampered';assert.equal((await lookupAlphaFoldCoordinates(accession,entryId,fetcher)).coordinateMap.chains[0].sequence,'MGA');assert.equal(calls,2);
  await assert.rejects(lookupAlphaFoldCoordinates(accession,'AF-P69905-F2',fetcher),/not in/);
  await assert.rejects(lookupAlphaFoldCoordinates('Q9Y261','AF-Q9Y261-F1',async()=>Response.json([{entryId:'AF-Q9Y261-F1',cifUrl:'https://evil.test/structure.cif'}])),/fixed-origin/);
  await assert.rejects(lookupAlphaFoldCoordinates('P68871','AF-P68871-F1',async url=>url.includes('/api/')?Response.json([{entryId:'AF-P68871-F1',cifUrl:'https://alphafold.ebi.ac.uk/files/AF-P68871-F1-model_v6.cif'}]):new Response('x',{headers:{'content-length':'8000001'}})),/8 MB/);
});
