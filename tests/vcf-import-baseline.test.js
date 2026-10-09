import test from 'node:test';
import assert from 'node:assert/strict';
import {importReferenceBaseline,createImportContext} from '../shared/import-source-context.js';
import {parseImport} from '../shared/import-format.js';
import {prepareImportedTracks} from '../server/import-tracks.js';
const text='##fileformat=VCFv4.5\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\nchr1\t11\tmatch\tA\tG\t.\tPASS\t.\nchr1\t12\tmismatch\tA\tG\t.\tPASS\t.\nchr2\t11\tother\tA\tG\t.\tPASS\t.\nchr1\t20\toutside\tA\tG\t.\tPASS\t.\n';
const state={genome:'hg38',chrom:'chr1',start:10,reference:'ACGT',sequence:'TTTTTT'};
const contigs={chr1:100,chr2:100};
test('VCF checks original baseline per record, never edited DNA or other loci',()=>{
 const reference=importReferenceBaseline(state,'hg38');
 const parsed=parseImport(text,{format:'vcf',assembly:'hg38',contigs,reference});
 assert.deepEqual(parsed.variants.map(v=>v.referenceMatch),[true,false,null,null]);
 assert.deepEqual(parsed.variants.map(v=>v.referenceCheck.status),['match','mismatch','unevaluated','unevaluated']);
 assert.match(parsed.variants[3].referenceCheck.reason,/outside/);
 assert.equal(parsed.variants[1].sourceFields[3],'A');
 assert.equal(state.sequence,'TTTTTT');
 for(const assembly of ['mm39',null])assert.equal(importReferenceBaseline(state,assembly),null);
 const other=parseImport(text,{format:'vcf',assembly:'mm39',contigs,reference});
 assert.ok(other.variants.every(v=>v.referenceMatch===null));
});
test('authoritative preparation binds baseline bytes and retains all contigs/checks',async()=>{
 const workspace={id:'owner',revision:3,state};
 const reference=importReferenceBaseline(state,'hg38');
 const context=await createImportContext({workspaceId:'owner',revision:3,assembly:'hg38',contigs,format:'vcf',name:'VCF',text,reference});
 const request={context,revision:3,format:'vcf',name:'VCF',text};
 const args={request,workspace,readContigs:async()=>Object.entries(contigs).map(([name,size])=>({name,size})),datasetId:'d'};
 const result=await prepareImportedTracks(args);
 assert.equal(result.recordCount,4);assert.equal(result.tracks.length,2);
 assert.deepEqual(result.tracks[0].features.flatMap(f=>f.details.variantRecords).map(v=>v.referenceMatch),[true,false,null]);
 await assert.rejects(prepareImportedTracks({...args,workspace:{...workspace,state:{...state,reference:'TCGT'}}}),/referenceBaselineHash/);
 await assert.rejects(prepareImportedTracks({...args,workspace:{...workspace,revision:4}}),/Workspace changed/);
 await assert.rejects(prepareImportedTracks({...args,request:{...request,context:{...context,referenceBaselineHash:undefined}}}),/referenceBaselineHash/);
  await assert.rejects(prepareImportedTracks({...args,request:{...request,format:'auto',context:{...context,format:'auto',referenceBaselineHash:undefined}}}),error=>error.status===400&&/resolved explicit/.test(error.message));
});
test('missing or ambiguous baseline never claims a reference match',()=>{
 for(const reference of [null,{genome:'hg38',chrom:'chr1',start:10,sequence:'NNNN'}]){
  const parsed=parseImport(text,{format:'vcf',assembly:'hg38',contigs,reference});
  assert.ok(parsed.variants.every(v=>v.referenceMatch===null));
 }
 assert.equal(importReferenceBaseline({...state,reference:null},'hg38'),null);
});
