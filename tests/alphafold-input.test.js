import test from "node:test";
import assert from "node:assert/strict";
import { buildAlphaFold3, normalizeSequence, safeStructureUrl } from "../shared/alphafold.js";

test("AF3 native export preserves DNA and distinct partner chains", () => {
  const output = buildAlphaFold3({ name: "complex", sequence: ">edited\nacgt\nACGT", seed: 7, partners: [{ type: "protein", sequence: "MPEPTIDE", id: "B" }, { type: "rna", sequence: "ACGU" }] });
  assert.deepEqual(output, { name: "complex", modelSeeds: [7], sequences: [{ dna: { id: "A", sequence: "ACGTACGT" } }, { protein: { id: "B", sequence: "MPEPTIDE" } }, { rna: { id: "C", sequence: "ACGU" } }], dialect: "alphafold3", version: 1 });
});
test("AF3 rejects ambiguous DNA, merged FASTA, invalid seeds and duplicate IDs", () => {
  for (const input of [{ sequence: "ACNT" }, { sequence: ">one\nACGT\n>two\nTGCA" }, { sequence: "ACGT", seed: -1 }, { sequence: "ACGT", partners: [{ type: "dna", sequence: "ACGT", id: "A" }] }, { sequence: "ACGT", type: "ligand" }, { sequence: "" }]) assert.throws(() => buildAlphaFold3(input));
  assert.equal(normalizeSequence(">protein\nMPEPTIDE", "protein"), "MPEPTIDE");
});
test("database download links disallow script and foreign URLs", () => {
  assert.equal(safeStructureUrl("javascript:alert(1)"), null);
  assert.equal(safeStructureUrl("https://example.com/test.cif"), null);
  assert.equal(safeStructureUrl("https://alphafold.ebi.ac.uk/files/test.cif"), "https://alphafold.ebi.ac.uk/files/test.cif");
});

test('partner type must be explicit even when its sequence happens to be valid DNA',()=>{
 const input={sequence:'ACGT',partners:[{sequence:'ACGT',id:'B'}]},before=structuredClone(input);
 assert.throws(()=>buildAlphaFold3(input),/partner.*type/i);assert.deepEqual(input,before);
 assert.throws(()=>buildAlphaFold3({sequence:'ACGT',partners:[{type:undefined,sequence:'ACGT'}]}),/partner.*type/i);
});

test('omitted main type, all legal partner types/falsy automatic IDs and25partner boundary remain unchanged',()=>{
 const partners=[{type:'dna',sequence:'ac gt'},{type:'rna',id:null,sequence:'ac gu'},{type:'protein',id:false,sequence:'ac de'},{type:'dna',id:0,sequence:'ACGT'},{type:'rna',id:'',sequence:'ACGU'},{type:'protein',id:'ZZZZ',sequence:'ACDE'}];
 const output=buildAlphaFold3({sequence:'ac gt',partners});assert.deepEqual(output.sequences,[{dna:{id:'A',sequence:'ACGT'}},{dna:{id:'B',sequence:'ACGT'}},{rna:{id:'C',sequence:'ACGU'}},{protein:{id:'D',sequence:'ACDE'}},{dna:{id:'E',sequence:'ACGT'}},{rna:{id:'F',sequence:'ACGU'}},{protein:{id:'ZZZZ',sequence:'ACDE'}}]);
 const full=Array.from({length:25},()=>({type:'dna',sequence:'ACGT'}));assert.equal(buildAlphaFold3({sequence:'ACGT',partners:full}).sequences.at(-1).dna.id,'Z');assert.throws(()=>buildAlphaFold3({sequence:'ACGT',partners:[...full,{type:'dna',sequence:'ACGT'}]}),/at most 25/);
});
