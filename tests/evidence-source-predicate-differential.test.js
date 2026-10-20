import test from 'node:test';
import assert from 'node:assert/strict';
import {workingEvidenceSource} from '../shared/evidence-source-context.js';
import {initialState,applyAction} from '../shared/model.js';

// Verbatim b72434e eligibility oracle, deliberately independent of candidate.
function originalWorkingEvidenceSource(track,record,state,revision){
 const reference=revision?.reference;
 if(!record||typeof record!=='object'||Array.isArray(record)||!reference||reference.assembly!==state.genome||reference.contig!==state.chrom)return false;
 const sources=[track,track?.scope,track?.sourceScope,record,record?.scope,record?.sourceScope,record?.anchor,record?.details?.transcriptModel];
 const assemblies=sources.flatMap(source=>[source?.genome,source?.assembly]);
 const contigs=sources.flatMap(source=>[source?.chrom,source?.contig]);
 assemblies.push(record?.details?.genome);contigs.push(record?.details?.chrom);
 if(record.details?.variantRecords!==undefined){
  if(!Array.isArray(record.details.variantRecords)||record.details.variantRecords.some(variant=>!variant||typeof variant.genome!=='string'||typeof variant.chrom!=='string'))return false;
  for(const variant of record.details.variantRecords){assemblies.push(variant.genome);contigs.push(variant.chrom);}
 }
 if(assemblies.some(value=>value!==undefined&&value!==reference.assembly)||contigs.some(value=>value!==undefined&&value!==reference.contig))return false;
 if(sources.some(source=>source?.coordinatePolicy==='unresolved'))return false;
 const domains=sources.flatMap(source=>[source?.domain,source?.coordinateDomain]).filter(value=>value!==undefined);
 return domains.every(value=>['reference','project','project-source'].includes(value));
}
const state={genome:'custom',chrom:'predicate'},revision={reference:{assembly:'custom',contig:'predicate'}};
const placements=[(t,r)=>t,(t,r)=>(t.scope={}),(t,r)=>(t.sourceScope={}),(t,r)=>r,(t,r)=>(r.scope={}),(t,r)=>(r.sourceScope={}),(t,r)=>(r.anchor={}),(t,r)=>((r.details||={}).transcriptModel={})];
function parity(track,record,s=state,rev=revision){
 const before=structuredClone({track,record,s,rev});
 const outcome=predicate=>{try{return {value:predicate(track,record,s,rev)};}catch(error){return {error:[error.name,error.message]};}};
 assert.deepEqual(outcome(workingEvidenceSource),outcome(originalWorkingEvidenceSource));
 assert.deepEqual({track,record,s,rev},before);
}

test('eligibility oracle parity for every scope/field and explicit unknown values',()=>{
 const values=[undefined,null,'',false,0,NaN,'custom','predicate','foreign','reference','project','project-source','unresolved','unknown',{},[]];
 for(const place of placements)for(const field of ['genome','assembly','chrom','contig','domain','coordinateDomain','coordinatePolicy'])for(const value of values){const t={},r={};place(t,r)[field]=value;parity(t,r);}
 for(const record of [undefined,null,false,0,'record',[],[{}]])parity({},record);
 for(const ref of [undefined,null,{}, {reference:null},{reference:{}},{reference:{assembly:'other',contig:'predicate'}},{reference:{assembly:'custom',contig:'other'}}])parity({}, {},state,ref);
 for(const track of [undefined,null,false,1,'track',[]])parity(track,{});
});

test('variant metadata, detailed source conflicts and sparse collections match original',()=>{
 const variants=[undefined,null,{},[],[null],[{}],[{genome:'custom'}],[{genome:'custom',chrom:'predicate'}],[{genome:'foreign',chrom:'predicate'}],[{genome:'custom',chrom:'other'}],[{genome:null,chrom:'predicate'}],Array(2)];
 for(const variantRecords of variants)for(const genome of [undefined,'custom','other',null])for(const chrom of [undefined,'predicate','other',null])parity({},{details:{variantRecords,genome,chrom}});
 parity({scope:{assembly:'custom',coordinateDomain:'reference'}},{anchor:{assembly:'custom',contig:'predicate',domain:'project'},sourceScope:{assembly:'foreign'}});
});

test('deterministic mixed nested declarations preserve exact predicate and inputs',()=>{
 let seed=179;const next=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
 const values=[undefined,null,'custom','predicate','reference','project','project-source','unresolved','foreign',false];
 const fields=['assembly','genome','contig','chrom','domain','coordinateDomain','coordinatePolicy'];
 for(let i=0;i<800;i++){const t={},r={};for(let j=0;j<6;j++)placements[next(placements.length)](t,r)[fields[next(fields.length)]]=values[next(values.length)];parity(t,r);}
});

test('eager accessor reads and thrown errors retain original evaluation order',()=>{
 function run(predicate,{conflict=false,throwAt=null}={}){
  const reads=[];
  // Descriptor objects are installed on ordinary scope objects; no observer
  // executes app work or changes an eligibility value after it was read.
  const scope=label=>{const object={};for(const field of ['genome','assembly','chrom','contig','domain','coordinateDomain','coordinatePolicy'])Object.defineProperty(object,field,{get(){reads.push(label+'.'+field);if(throwAt===label+'.'+field)throw Error('fixture getter');return field==='assembly'&&conflict?'foreign':undefined;}});return object;};
  const t=scope('track'),r=scope('record');t.scope=scope('track.scope');r.details={transcriptModel:scope('transcript')};
  let result,error;try{result=predicate(t,r,state,revision);}catch(caught){error=[caught.name,caught.message];}return {reads,result,error};
 }
 for(const options of [{},{conflict:true},{throwAt:'transcript.contig'},{throwAt:'record.domain'}])assert.deepEqual(run(workingEvidenceSource,options),run(originalWorkingEvidenceSource,options));
});

test('real model edit maps eligible source evidence and preserves foreign/unresolved evidence',()=>{
 const tracks=[{id:'genes',kind:'genes',features:[{start:10,end:20,name:'eligible'},{start:30,end:40,name:'foreign',assembly:'other'},{start:45,end:50,name:'unresolved',coordinatePolicy:'unresolved'}]}];
 const loaded=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'predicate',start:0,sequence:'ACGT'.repeat(25),tracks}});
 const before=structuredClone(loaded),edited=applyAction(loaded,{id:'edit',userId:'actor',type:'edit',payload:{start:0,end:0,sequence:'AA'}});
 assert.deepEqual(loaded,before);
 assert.equal(edited.tracks[0].features[0].start,12);assert.equal(edited.tracks[0].features[0].end,22);
 assert.equal(edited.tracks[0].features[0].mappingStatus,'source-evidence-mapped-to-draft');
 assert.strictEqual(edited.tracks[0].features[1],loaded.tracks[0].features[1]);assert.strictEqual(edited.tracks[0].features[2],loaded.tracks[0].features[2]);
});
