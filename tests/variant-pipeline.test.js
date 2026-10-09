import test from 'node:test';
import assert from 'node:assert/strict';
import {parseImport} from '../shared/import-format.js';
import {collectImportedVariants,scopedVariantConsequences,prepareVariantRequest} from '../shared/variant-consequences.js';
import {runAutomaticAnalysis,localExecutionKey,bindLocalResult} from '../shared/automatic-analysis.js';
import {layerDependencyKey} from '../shared/local-layer-state.js';
const state={genome:'test',chrom:'chr1',start:0,sequence:'ATGAAATAA',reference:'ATGAAATAA'};
const transcript={id:'tx',strand:'+',geneticCode:1,cdsStart:0,cdsEnd:9,exons:[{start:0,end:9}]};
const imported=parseImport('##fileformat=VCFv4.5\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS\nchr1\t4\ta\tA\tG\t40\tPASS\t.\tGT:PS\t1|0:7\nchr1\t5\tb\tA\tC\t20\tLowQual\t.\tGT:PS\t1|0:7\n',{format:'vcf',assembly:'test'});
const tracks=[{id:'vcf',kind:'variants',features:imported.records}];
const input={state,owner:'w',domain:'project',transcript,transcripts:[transcript],variants:imported.variants,variantSample:'S',settings:{motifs:false}};
test('large aggregate variant/transcript workload refuses all interpretations and output remains bounded',()=>{
  const large={...state,sequence:'ATG'.repeat(33333),reference:'ATG'.repeat(33333)};
  const models=Array.from({length:50},(_,i)=>({...transcript,id:'t'+i,cdsEnd:large.reference.length,exons:[{start:0,end:large.reference.length}]}));
  const records=Array.from({length:100},(_,i)=>({...imported.variants[0],id:'v'+i,start:i*3,reference:'A',genotype:{...imported.variants[0].genotype,phased:false}}));
  const request=prepareVariantRequest(large,records,'S');assert.equal(request.capped,false);
  const result=scopedVariantConsequences(large,models,[],undefined,request);
  assert.equal(result.status,'unresolved');assert.equal(result.interpretations.length,0);assert.ok(result.workload.predictedCodingBases>30000);assert.equal(result.totalInterpretations,200);assert.ok(JSON.stringify(result).length<200000);
  const small=scopedVariantConsequences(state,[transcript],imported.variants,'S');
  const c=small.interpretations[0].transcripts[0].consequences;
  assert.equal(c.current.residues,undefined);assert.equal(c.baseline.cds,undefined);assert.equal(c.current.protein,'MA*');assert.ok(JSON.stringify(small).length<768000);
});
test('10,000 imported records produce bounded whole-scope refusal, not partial phase input',()=>{
  const records=Array.from({length:10000},(_,i)=>({...imported.variants[0],id:'v'+i,sourceFields:['x'.repeat(1000)]}));
  const request=prepareVariantRequest(state,records,'S');
  assert.equal(request.records.length,0);assert.equal(request.capped,true);assert.equal(request.scope.insideBaseline,10000);assert.equal(request.omittedForLimit,10000);
  assert.ok(JSON.stringify(request).length<2000);assert.equal(records.length,10000);
  const result=runAutomaticAnalysis({...input,variants:undefined,variantSample:undefined,variantRequest:request});
  assert.equal(result.variantConsequences.status,'unresolved');assert.equal(result.variantConsequences.interpretations.length,0);
});
test('prepared request retains exact scientific/provenance fields but omits repeated raw columns',()=>{
  const records=imported.variants.map(record=>({...record,sourceFields:['large raw row'],sampleFields:{unused:'raw'},sourceTrack:'track'}));
  const request=prepareVariantRequest(state,records,'S');
  assert.deepEqual(request.records[0].genotype,records[0].genotype);assert.equal(request.records[0].reference,records[0].reference);assert.deepEqual(request.records[0].alternates,records[0].alternates);
  assert.equal(request.records[0].sourceVersion,records[0].sourceVersion);assert.equal(request.records[0].sourceFields,undefined);assert.equal(request.records[0].sampleFields,undefined);
  const result=runAutomaticAnalysis({...input,variants:undefined,variantSample:undefined,variantRequest:request});
  assert.equal(result.variantConsequences.interpretations[0].transcripts[0].consequences.current.protein,'MA*');
  const changed={...input,variants:undefined,variantRequest:prepareVariantRequest(state,records,'absent')};
  assert.notEqual(localExecutionKey({...changed,variantRequest:request}),localExecutionKey(changed));
  const huge=prepareVariantRequest(state,[{...records[0],alternates:['A'.repeat(140000)]}],'S');assert.equal(huge.capped,true);assert.equal(huge.records.length,0);
});
test('enabled imported records flow through exact sample selection into automatic transcript layer',()=>{
  assert.equal(collectImportedVariants(tracks,{vcf:false}).records.length,0);
  assert.deepEqual(collectImportedVariants(tracks,{}).samples,['S']);
  const result=runAutomaticAnalysis(input);
  assert.equal(result.variantConsequences.interpretations[0].transcripts[0].consequences.current.protein,'MA*');
  assert.equal(result.variantConsequences.records[1].filter,'LowQual');
  assert.equal(result.variantConsequences.records[0].quality,40);
  assert.equal(state.sequence,'ATGAAATAA');
  assert.equal(runAutomaticAnalysis({...input,variantSample:''}).variantConsequences.status,'unresolved');
  assert.equal(runAutomaticAnalysis({...input,transcript:null,transcripts:[]}).variantConsequences.status,'unresolved');
});
test('out-of-baseline phased member blocks partial haplotype and caps do not truncate phase sets',()=>{
  const outside={...imported.variants[1],start:20};
  const result=scopedVariantConsequences(state,[transcript],[imported.variants[0],outside],'S');
  assert.equal(result.scope.insideBaseline,1);assert.equal(result.scope.outsideBaseline,1);
  assert.ok(result.interpretations.every(item=>item.status==='unresolved'));
  const capped=scopedVariantConsequences(state,[transcript],Array.from({length:101},()=>imported.variants[0]),'S');
  assert.equal(capped.capped,true);assert.equal(capped.interpretations.length,0);assert.equal(capped.omittedForLimit,101);
});
test('source files remain independent and mismatched REF remains unresolved',()=>{
  const other={...imported.variants[1],genotype:{...imported.variants[1].genotype,phaseSource:'other-file'}};
  assert.equal(scopedVariantConsequences(state,[transcript],[imported.variants[0],other],'S').interpretations.length,4);
  const mismatch=scopedVariantConsequences(state,[transcript],[{...imported.variants[0],reference:'C'}],'S');
  assert.match(mismatch.unresolved[0].reason,/mismatch/);
});
test('variant dependencies invalidate transcripts only and paused outputs never remain active',()=>{
  const cache=new Map(),first=runAutomaticAnalysis(input,cache),changed={...input,variantSample:'other'};
  assert.notEqual(layerDependencyKey(input,'transcripts'),layerDependencyKey(changed,'transcripts'));
  assert.equal(layerDependencyKey(input,'motifs'),layerDependencyKey(changed,'motifs'));
  assert.equal(bindLocalResult({key:localExecutionKey(input),result:first},changed,localExecutionKey(changed)),null);
  const paused=runAutomaticAnalysis({...changed,settings:{layers:{transcripts:{paused:true}}}},cache);
  assert.equal(paused.variantConsequences,undefined);assert.equal(paused.frozenLayers.transcripts.status,'stale');
  assert.equal(paused.frozenLayers.transcripts.result.variantConsequences.scope.sample,'S');
});
