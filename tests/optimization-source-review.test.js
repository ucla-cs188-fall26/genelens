import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction,reverseComplement} from '../shared/model.js';
import {transcriptContext} from '../shared/transcript-consequences.js';
import {verifiedOptimizationSource,declaredCodonSourceContext,optimizationExecutionContext} from '../shared/optimization-source.js';
import {restoreComputationManifest} from '../shared/analysis-run.js';

const state=applyAction(initialState(),{id:'source',type:'load',payload:{genome:'custom',chrom:'synthetic',start:100,sequence:'ATGAAACCCGGG',tracks:[]}});
test('source verification checks actual objective and candidate sites, not an unused matching template',()=>{
 assert.equal(verifiedOptimizationSource('motif',{sequence:'CCCCCC'},state),false);
 assert.equal(verifiedOptimizationSource('motif',{sequence:state.sequence},state),true);
 assert.equal(verifiedOptimizationSource('codon',{sequence:state.sequence,protein:'FFFF'},state),false);
 assert.equal(verifiedOptimizationSource('codon',{sequence:state.sequence,protein:'MKPG'},state),true);
 assert.equal(verifiedOptimizationSource('codon',{protein:'MKPG'},state),false);
 for(const kind of ['primer','multiplex-pcr']){
  assert.equal(verifiedOptimizationSource(kind,{sequence:state.sequence},state),true);
  assert.equal(verifiedOptimizationSource(kind,{sequence:state.sequence,candidates:[{start:0,end:12,forward:'TTT',reverse:'AAA'}]},state),false);
  assert.equal(verifiedOptimizationSource(kind,{sequence:state.sequence,candidates:[{start:0,end:12,forward:'ATG',reverse:reverseComplement('GGG')}]},state),true);
 }
});
test('annotated spliced CDS source evidence survives actual durable context and recovery',async()=>{
 const model={id:'spliced',genome:state.genome,chrom:state.chrom,strand:'+',status:'ready',geneticCode:1,exons:[{start:100,end:103},{start:109,end:112}],cdsSegments:[{start:100,end:103},{start:109,end:112}],cdsStart:100,cdsEnd:112};
 const interpreted=transcriptContext(state,model);assert.equal(interpreted.cds,'ATGGGG');assert.equal(interpreted.protein,'MG');
 const evidence=declaredCodonSourceContext(interpreted,state);assert.ok(evidence);
 const input={sequence:interpreted.cds,protein:interpreted.protein,geneticCode:1,codonSourceContext:evidence};assert.equal(verifiedOptimizationSource('codon',input,state),true);
 const context=optimizationExecutionContext(state);assert.equal(verifiedOptimizationSource('codon',input,context),true);
 const restored=await restoreComputationManifest({id:'saved',workspaceId:'w',action:'optimization',input:{kind:'codon',input},context,status:'completed',output:{sequence:'ATGGGG'}});assert.equal(restored.scope,'sequence');assert.equal(restored.source.sequence,state.sequence);assert.deepEqual(restored.inputs.codonSourceContext,evidence);
 assert.equal(verifiedOptimizationSource('codon',input,{...state,sequence:state.sequence.replace('A','C')}),false);
});
test('JSON-imported malformed transcript source metadata never throws during rendering',()=>{
 const model={id:'spliced',genome:state.genome,chrom:state.chrom,strand:'+',status:'ready',geneticCode:1,exons:[{start:100,end:112}],cdsStart:100,cdsEnd:112};
 const interpreted=transcriptContext(state,model),evidence=declaredCodonSourceContext(interpreted,state);assert.ok(evidence);
 const input={sequence:interpreted.cds,protein:interpreted.protein,codonSourceContext:evidence};
 for(const broken of [{exons:[null]},{exons:[1]},{cdsSegments:[null]},{cdsSegments:[1]},{cdsSegments:{}},{exons:[]}]){
  const imported=JSON.parse(JSON.stringify({...input,codonSourceContext:{...evidence,transcript:{...evidence.transcript,...broken}}}));
  assert.doesNotThrow(()=>verifiedOptimizationSource('codon',imported,state));assert.equal(verifiedOptimizationSource('codon',imported,state),false);
 }
});
