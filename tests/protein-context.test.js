import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareAnnotatedProtein,verifiedProteinIdentity,structureResidueMapping} from '../shared/protein-context.js';
import {transcriptModel,transcriptContext} from '../shared/automatic-analysis.js';
import {buildAlphaFold3} from '../shared/alphafold.js';
import {codonContextBinding,mergeLinkedFields} from '../shared/analysis-binding.js';
import {optimize,translate} from '../server/optimization.js';

test('terminal CDS stop is retained in mapping but omitted from an exportable protein chain',()=>{
  const context={status:'ready',cds:'ATGAAATAA',protein:'MK*',incompleteCodon:0,residues:[{index:1,aminoAcid:'M'},{index:2,aminoAcid:'K'},{index:3,aminoAcid:'*'}]};
  const prepared=prepareAnnotatedProtein(context);assert.equal(prepared.sequence,'MK');assert.equal(prepared.residues.length,2);assert.equal(prepared.stopCodon.index,3);assert.equal(context.protein,'MK*');
  assert.equal(buildAlphaFold3({type:'protein',sequence:prepared.sequence}).sequences[0].protein.sequence,'MK');
});
test('internal stops, ambiguous products and incomplete CDS are not prepared as definitive proteins',()=>{
  for(const context of [{status:'ready',protein:'M*K*'},{status:'ready',protein:'MXK'},{status:'ready',protein:'MK',incompleteCodon:1},{status:'partial',protein:'MK'},{status:'ready',protein:'*'}])assert.equal(prepareAnnotatedProtein(context).status,'unresolved');
  assert.equal(prepareAnnotatedProtein({status:'ready',protein:'MK'}).sequence,'MK');
});
test('annotated codon binding replaces inherited example protein so optimizer uses the actual CDS',async()=>{
  const transcript={status:'ready',cds:'ATGAAATAA',protein:'MK*',incompleteCodon:0,geneticCode:1};
  const prepared=codonContextBinding(transcript,{}),bound=mergeLinkedFields({protein:'MALWMRLLPLL',frequencies:{}},prepared.derived,{});
  assert.equal(bound.values.protein,'MK*');assert.equal(bound.values.sequence,'ATGAAATAA');
  const result=await optimize('codon',bound.values);assert.equal(translate(result.sequence),'MK*');assert.equal(result.protein,'MK*');
});

test('annotated codon binding without a declared interpretation remains unresolved before optimization',async()=>{
 const prepared=codonContextBinding({status:'ready',cds:'ATGAAATAA',protein:'MK*'},{});
 assert.equal(prepared.derived.geneticCode,null);
 await assert.rejects(optimize('codon',prepared.derived),/Standard genetic code.*nonstandard or unresolved/);
});
test('manual protein/CDS overrides stay pinned without an inherited conflicting example',()=>{
  const transcript={status:'ready',cds:'ATGAAATAA',protein:'MK*'};
  const protein=codonContextBinding(transcript,{protein:'user-supplied'});assert.deepEqual(protein.derived,{sequence:''});
  const sequence=codonContextBinding(transcript,{sequence:'user-supplied'});assert.deepEqual(sequence.derived,{protein:''});
  const both=codonContextBinding(transcript,{sequence:'user-supplied',protein:'user-supplied'});assert.deepEqual(both.derived,{});
  assert.deepEqual(codonContextBinding(null,{sequence:'linked',protein:'linked'}).derived,{sequence:'',protein:''});
});
test('only explicit verified accession metadata propagates from transcript to protein context',()=>{
  const feature={name:'NM_test.1',genome:'hg38',chrom:'chr1',strand:'+',details:{exonStarts:'100,',exonEnds:'109,',cdsStart:100,cdsEnd:109,accession:'P69905',verifiedAccession:true,accessionSource:'Explicit curated protein mapping',accessionVersion:'2026'}};
  const transcript=transcriptModel(feature),state={genome:'hg38',chrom:'chr1',start:100,sequence:'ATGAAATAA',reference:'ATGAAATAA'};
  const context=transcriptContext(state,transcript);assert.equal(context.accession,'P69905');assert.equal(context.verifiedAccession,true);assert.equal(context.accessionProvenance.source,'Explicit curated protein mapping');assert.equal(context.origin.transcriptId,'NM_test.1');
  assert.equal(transcriptContext({...state,chrom:'chr2'},transcript).accession,undefined);
  assert.deepEqual(verifiedProteinIdentity({name:'P69905',accession:'P69905'}),{});
  assert.deepEqual(verifiedProteinIdentity({accession:'NM_000001',verifiedAccession:true}),{});
  assert.deepEqual(verifiedProteinIdentity({accession:'P69905',verifiedAccession:'true'}),{});
  const preferred=verifiedProteinIdentity({accession:'P69905',verifiedAccession:true,source:'primary',details:{accession:'P68871',verifiedAccession:true,source:'secondary'}});assert.equal(preferred.accession,'P69905');
});
test('exact structure fragment maps existing residues without shifting terminal-stop coordinates',()=>{
  const state={genome:'hg38',chrom:'chr1',start:100,sequence:'ATGAAATAA',reference:'ATGAAATAA'},tx={id:'tx',version:'1',strand:'+',exons:[{start:100,end:109}],cdsStart:100,cdsEnd:109,geneticCode:1};
  const context=transcriptContext(state,tx),mapping=structureResidueMapping({uniprotSequence:'MK',uniprotStart:2,uniprotEnd:2},context);
  assert.equal(mapping.status,'fragmentary');assert.equal(mapping.mapped[0].index,2);assert.deepEqual(mapping.mapped[0].bases.map(base=>base.source),[103,104,105]);assert.equal(mapping.stopCodon.index,3);assert.deepEqual(mapping.unavailable,[{start:1,end:1,reason:'outside reported structure fragment'}]);
  assert.equal(structureResidueMapping({uniprotSequence:'MK',uniprotStart:1,uniprotEnd:2},context).status,'exact-sequence');
  assert.equal(structureResidueMapping({uniprotSequence:'MK',uniprotStart:1,uniprotEnd:3},context).status,'unresolved-coverage');
  const mismatch=structureResidueMapping({uniprotSequence:'ML',uniprotStart:1,uniprotEnd:2},context);assert.equal(mismatch.status,'reference-only');assert.deepEqual(mismatch.mapped,[]);
});
