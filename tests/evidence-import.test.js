import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeEvidence,trackCompatibility} from '../shared/evidence.js';
import {parseImport,exportBed,exportFasta,validateProjectBundle} from '../shared/import-format.js';
test('evidence preserves signed missing values, scoped identity and unsupported discovery',()=>{
 const context={assembly:'hg38',chrom:'chr1',track:'test'};
 const row={chromStart:0,chromEnd:1,name:'A',value:-3};
 const a=normalizeEvidence(row,context),b=normalizeEvidence({...row},context);
 assert.equal(a.id,b.id);assert.equal(a.value,-3);assert.equal(a.anchor.start0,0);
 assert.notEqual(a.id,normalizeEvidence({...row,name:'B'},context).id);
 assert.equal(normalizeEvidence({start:0,end:1},context).value,null);
 assert.equal(trackCompatibility({type:'bam'}).state,'unsupported');
 assert.equal(trackCompatibility({type:'bed 6'}).renderer,'interval');
});
test('project validation refuses executable/privileged operations and unsafe nested keys',()=>{
 const bundle={state:{sequence:'ACGT',genome:'custom',chrom:'demo',start:0,annotations:[]},events:[]};
 assert.deepEqual(validateProjectBundle(bundle),bundle);
 assert.notEqual(validateProjectBundle(bundle),bundle);
 assert.throws(()=>validateProjectBundle({...bundle,events:[{id:'1',type:'submitAlphaFoldJob',payload:{}}]}),/operation/);
 assert.throws(()=>validateProjectBundle(JSON.parse('{"state":{"sequence":"ACGT","genome":"custom","chrom":"demo","start":0,"annotations":[]},"__proto__":{}}')),/Unsafe/);
 assert.throws(()=>validateProjectBundle({...bundle,state:{...bundle.state,annotations:[{id:'bad',start:1,end:8}]}}),/interval/);
});
test('imports validate reference bounds, alphabets and coordinate conversion',()=>{
 const options={assembly:'demo',contigs:{chr1:100}};
 assert.equal(parseImport('>id\nACGTRYN',{format:'fasta'}).sequences[0].sequence,'ACGTRYN');
 assert.throws(()=>parseImport('>id\nACGTX',{format:'fasta'}),/alphabet/);
 assert.throws(()=>parseImport('chr1\t0\t101',{...options,format:'bed'}),/length/);
 const bed=parseImport('chr1\t0\t5\tname\t0\t-',{...options,format:'bed'}).records[0];
 const gff=parseImport('chr1\tsrc\texon\t1\t5\t.\t-\t.\tID=e1;Parent=t1',{...options,format:'gff3'}).records[0];
 assert.equal(bed.start,gff.start);assert.equal(bed.end,gff.end);assert.equal(gff.details.attributes.Parent,'t1');
 assert.equal(exportBed([bed]),'chr1\t0\t5\tname\t0\t-\n');
 assert.equal(exportFasta('ACGT','id'),'>id\nACGT\n');
});
test('lossless project accepts bounded undo batches and rejects broken segment maps or anchors',()=>{
 const state={sequence:'AC',genome:'custom',chrom:'demo',start:0,annotations:[],sequenceRevision:{id:'r1',segments:[{id:'seg',offset:0,length:2,referenceStart:0,orientation:'+'}]}};
 const bundle={state,events:[{id:'undo',type:'batch',payload:{actions:[{type:'edit',payload:{start:0,end:0,sequence:'A'}}]}}]};
 assert.equal(validateProjectBundle(bundle).events[0].type,'batch');
 assert.throws(()=>validateProjectBundle({...bundle,state:{...state,sequence:'ACG'}}),/segments/);
 assert.throws(()=>validateProjectBundle({...bundle,state:{...state,annotations:[{id:'a',start:0,end:1,anchor:{kind:'interval',domain:'project',assembly:'hg38',contig:'chr1',start:0,end:1,strand:'+',segments:[]}}]}}),/anchor/);
 assert.throws(()=>validateProjectBundle({...bundle,initial:{sequence:'BAD?',annotations:[]}}),/sequence/);
});
test('snapshot-only project imports cannot bypass view and exact-selection bounds',()=>{
 const state={sequence:'AC',genome:'custom',chrom:'demo',start:0,annotations:[]};
 assert.throws(()=>validateProjectBundle({state:{...state,view:{span:12,camera:{position:[0,0],target:[0,0,0]}}}}),/camera/);
 assert.throws(()=>validateProjectBundle({state:{...state,view:{span:12,pinnedCards:Array(11).fill({})}}}),/10/);
 assert.throws(()=>validateProjectBundle({state:{...state,view:{span:-100}}}),/span/);
 assert.throws(()=>validateProjectBundle({state:{...state,selection:{kind:'interval-set',intervals:[{start:0,end:3}]}}}),/exact loaded/);
});
