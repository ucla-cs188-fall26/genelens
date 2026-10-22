import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {generatePilotFixtures} from '../problems/v4/pilot-fixtures/generate-pilot-fixtures.mjs';
import {parseImport} from '../shared/import-format.js';
import {transcriptContext,localConsequences} from '../shared/automatic-analysis.js';
import {displayedEdit,reviseSequence} from '../shared/coordinate-model.js';

test('pilot bundle is deterministic bounded SIMULATED supported-import text, not measured or participant evidence',()=>{
 const first=generatePilotFixtures(),second=generatePilotFixtures();assert.deepEqual(first,second);assert.match(first.status,/NOT A HUMAN PILOT RESULT/);assert.equal(first.source,'SIMULATED');assert.equal(first.assembly,'custom');assert.equal(first.files.length,4);
 assert.deepEqual(first.files.map(file=>file.name),['PILOT_A.fasta','PILOT_A.gff3','PILOT_B.fasta','PILOT_B.gff3']);
 for(const file of first.files){assert.ok(file.bytes<4096);assert.equal(file.bytes,Buffer.byteLength(file.content));assert.equal(file.sha256,createHash('sha256').update(file.content).digest('hex'));assert.equal(file.content.includes('\r'),false);assert.match(file.content,/SIMULATED/);}
 assert.ok(first.limitations.some(item=>item.includes('No measured')));
});
for(const id of ['PILOT_A','PILOT_B'])test(`${id} actual import/transcript producers match independent strand, phase, CDS and protein expectations`,()=>{
 const bundle=generatePilotFixtures(),expected=bundle.expected[id],fasta=bundle.files.find(file=>file.name===id+'.fasta'),gff=bundle.files.find(file=>file.name===id+'.gff3');
 const parsedDNA=parseImport(fasta.content,{format:'fasta'});assert.equal(parsedDNA.sequences.length,1);const dna=parsedDNA.sequences[0];assert.equal(dna.id,id);assert.equal(dna.sequence.length,173);
 const parsed=parseImport(gff.content,{format:'gff3',assembly:'custom',contigs:{[id]:173}});assert.equal(parsed.transcriptModels.length,id==='PILOT_A'?2:1);
 const state={genome:'custom',chrom:id,start:0,sequence:dna.sequence,reference:dna.sequence},before=structuredClone(state);
 for(const model of parsed.transcriptModels){const answer=expected.transcripts[model.id];assert.ok(answer);assert.equal(model.status,'ready');assert.equal(model.strand,expected.strand);assert.equal(Number(model.geneticCode),1);assert.deepEqual(model.cdsSegments.map(segment=>segment.phase),answer.phases);
  const result=transcriptContext(state,model);assert.equal(result.status,'ready');assert.equal(result.cds,answer.cds);assert.equal(result.protein,answer.protein);if(answer.secondResidueSources)assert.deepEqual(result.residues[1].bases.map(base=>base.source),answer.secondResidueSources);
 }
 assert.deepEqual(state,before);
});
test('PILOT_A intended exact base3 edit preserves source and yields both declared isoform consequences',()=>{
 const bundle=generatePilotFixtures(),answer=bundle.expected.PILOT_A,sequence=parseImport(bundle.files[0].content,{format:'fasta'}).sequences[0].sequence,models=parseImport(bundle.files[1].content,{format:'gff3',assembly:'custom'}).transcriptModels;
 const state={genome:'custom',chrom:'PILOT_A',start:0,sequence,reference:sequence},before=structuredClone(state);assert.equal(sequence[answer.edit.start],answer.edit.before);
 const edit=displayedEdit(sequence,{start:answer.edit.start,end:answer.edit.end,sequence:answer.edit.replacement,strand:answer.edit.strand});assert.deepEqual(edit.payload,{start:2,end:3,sequence:'A'});
 const current={...state,sequence:sequence.slice(0,2)+'A'+sequence.slice(3),sequenceRevision:reviseSequence(state,edit.payload,'SIMULATED-pilot-edit')};assert.equal(current.sequence,answer.edit.sequence);assert.equal(current.reference,sequence);
 for(const model of models){const result=localConsequences(current,model),expected=answer.edit.transcripts[model.id];assert.equal(result.status,'ready');assert.equal(result.current.cds,expected.cds);assert.equal(result.current.protein,expected.protein);assert.deepEqual(result.changes,[{...answer.edit.change,baselineResidue:answer.edit.change.residue,currentResidue:answer.edit.change.residue,alignment:'retained-source-triplet'}]);assert.equal(result.frameChanged,false);assert.match(result.interpretation,/not phenotype or experimental validation/);}
 assert.deepEqual(state,before);assert.deepEqual(answer.interval,{start:64,end:85,strand:'+',display:'65–85'});
});
