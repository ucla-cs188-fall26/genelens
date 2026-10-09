import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseImport,exportBed} from '../shared/import-format.js';
import {createImportContext,partitionImportedRecords,sourceScopedImportedTracks,projectImportedTracks,isImportedTrack,customImportBaseline} from '../shared/import-source-context.js';
import {prepareImportedTracks} from '../server/import-tracks.js';
import {initialState,applyAction} from '../shared/model.js';
const contigs={chr1:1000,chr2:1000},text='chr1\t2\t8\tfirst\nchr2\t10\t20\tsecond';
async function fixture(assembly='mm39'){
 const workspace={id:'owner',revision:0,state:{...initialState(),genome:'hg38',chrom:'chr1',sequence:'ACGTACGTACGT',reference:'ACGTACGTACGT',start:0}};
 const context=await createImportContext({workspaceId:'owner',revision:0,assembly,contigs,format:'bed',name:'Imported data',text});
 return {workspace,request:{revision:0,format:'bed',name:'Imported data',text,context},readContigs:async()=>Object.entries(contigs).map(([name,size])=>({name,size})),datasetId:'dataset'};
}
test('accepted source assembly and ALL contigs survive prepare, edit and export',async()=>{
 const f=await fixture(),p=await prepareImportedTracks(f);assert.equal(p.tracks.length,2);assert.deepEqual(p.tracks.map(t=>t.contig),['chr1','chr2']);
 assert.equal(p.tracks[0].features[0].anchor.assembly,'mm39');
 const state={...f.workspace.state,tracks:p.tracks},edited=applyAction(state,{id:'edit',type:'edit',payload:{start:1,end:1,sequence:'AA'}});
 assert.deepEqual(edited.tracks,p.tracks);assert.match(exportBed(edited.tracks.flatMap(t=>t.features)),/chr2\t10\t20/);
 assert.equal(sourceScopedImportedTracks(p.tracks,state).flatMap(t=>t.features).length,0);
 assert.equal(sourceScopedImportedTracks(p.tracks,{genome:'mm39',chrom:'chr2'}).flatMap(t=>t.features).length,1);
});
test('unknown assembly remains retained/exportable without inferred placement',async()=>{
 const f=await fixture(null),p=await prepareImportedTracks(f);assert.equal(p.tracks[0].features[0].anchor.assembly,null);
 assert.equal(projectImportedTracks(p.tracks,{...f.workspace.state,browsingReference:true}).flatMap(t=>t.features).length,0);
 assert.match(exportBed(p.tracks.flatMap(t=>t.features)),/chr1\t2\t8/);
});
test('missing, changed text/catalog/owner/revision context refuses; await races refuse',async()=>{
 const f=await fixture();await assert.rejects(prepareImportedTracks({...f,request:{...f.request,context:null}}),/Explicit/);
 await assert.rejects(prepareImportedTracks({...f,request:{...f.request,text:text+'\nchr1\t30\t31'}}),/textHash/);
 await assert.rejects(prepareImportedTracks({...f,readContigs:async()=>[{name:'chr1',size:999}]}),/contigCatalogHash/);
 await assert.rejects(prepareImportedTracks({...f,workspace:{...f.workspace,id:'other'}}),/Workspace/);
 await assert.rejects(prepareImportedTracks({...f,readContigs:async()=>{f.workspace.revision++;return Object.entries(contigs).map(([name,size])=>({name,size}));}}),/Workspace/);
});
test('display fragments exclude insertions; raw biological coordinates remain source anchored',async()=>{
 const f=await fixture('hg38'),p=await prepareImportedTracks(f),state={...f.workspace.state,tracks:p.tracks};
 const edited=applyAction(state,{id:'insert',type:'edit',payload:{start:4,end:4,sequence:'AA'}}),shown=projectImportedTracks(p.tracks,edited)[0];
 assert.deepEqual(shown.features.map(f=>[f.start,f.end]),[[2,4],[6,10]]);
 assert.deepEqual(sourceScopedImportedTracks(p.tracks,edited)[0].features.map(f=>[f.start,f.end]),[[2,8]]);
 assert.equal(projectImportedTracks(p.tracks,{...edited,sequenceRevision:{}})[0].features.length,0);
});
test('legacy singleton anchors resolve, partial status preserved; contradictory identity is unavailable',()=>{
 const feature=parseImport('chr1\t2\t8',{format:'bed',assembly:'hg38'}).records[0];
 const track={id:'legacy',status:'partial',features:feature};assert.equal(isImportedTrack(track),true);
 assert.equal(sourceScopedImportedTracks([track],{genome:'hg38',chrom:'chr1'})[0].status,'partial');
 assert.equal(sourceScopedImportedTracks([{...track,assembly:'mm39'}],{genome:'hg38',chrom:'chr1'})[0].features.length,0);
});
test('conflicting nested VCF identity blocks complete dataset rather than silently removing phase member',()=>{
 const parsed=parseImport('##fileformat=VCFv4.2\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS\nchr1\t3\t.\tG\tA\t.\tPASS\t.\tGT:PS\t0|1:1\nchr1\t5\t.\tA\tG\t.\tPASS\t.\tGT:PS\t0|1:1',{format:'vcf',assembly:'hg38'});
 const tracks=partitionImportedRecords(parsed,{assembly:'hg38',format:'vcf',textHash:'hash',coordinatePolicy:'declared-assembly'},'v');
 assert.equal(sourceScopedImportedTracks(tracks,{genome:'hg38',chrom:'chr1',start:0,end:4})[0].features.length,2,'raw science retains phase members outside viewport');
 tracks[0].features[1].details.variantRecords[0].genome='mm39';
 assert.equal(sourceScopedImportedTracks(tracks,{genome:'hg38',chrom:'chr1'})[0].features.length,0);
 tracks[0].features[1].details.variantRecords=[null];assert.equal(sourceScopedImportedTracks(tracks,{genome:'hg38',chrom:'chr1'})[0].features.length,0);
});
test('custom import coordinates bind original baseline, not inserted/deleted working length',async()=>{
 const base={...initialState(),genome:'custom',chrom:'local',start:100,sequence:'ACGTACGT',reference:'ACGTACGT'},deleted=applyAction(base,{id:'delete',type:'edit',payload:{start:4,end:8,sequence:''}});
 const baseline=customImportBaseline(deleted);assert.deepEqual(baseline,{contigs:{local:108},minimums:{local:100},start:100,end:108});
 const text='local\t105\t108\tdeleted-tail',context=await createImportContext({workspaceId:'w',revision:1,assembly:'custom',...baseline,format:'bed',name:'Original baseline',text});
 const prepared=await prepareImportedTracks({workspace:{id:'w',revision:1,state:deleted},request:{context,revision:1,format:'bed',name:'Original baseline',text},datasetId:'custom'});
 assert.equal(prepared.tracks[0].features[0].anchor.start0,105);assert.equal(projectImportedTracks(prepared.tracks,deleted)[0].features.length,0);
 const inserted=applyAction(base,{id:'insert',type:'edit',payload:{start:8,end:8,sequence:'AAAA'}});
 assert.equal(customImportBaseline(inserted).end,108);
 assert.throws(()=>parseImport('local\t108\t110',{format:'bed',assembly:'custom',...customImportBaseline(inserted)}),/length/);
 assert.throws(()=>parseImport('local\t99\t101',{format:'bed',assembly:'custom',...baseline}),/precedes/);
 assert.equal(customImportBaseline({...base,reference:undefined}),null);
});
